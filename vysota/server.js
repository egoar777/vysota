import express from 'express'
import { Pool } from 'pg'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { browserModules } from './browser-modules.js'

const file = (path) => fileURLToPath(new URL(path, import.meta.url))
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status })
}

export function interval({ start, end }) {
  // The client sends wall-clock times in Minsk, independently of the visitor's time zone.
  const instant = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))
      fail(400, 'Укажите дату и время посещения.')
    const wall = new Date(value + ':00Z')
    if (!Number.isFinite(+wall) || wall.toISOString().slice(0, 16) !== value)
      fail(400, 'Проверьте дату и время.')
    return new Date(value + ':00+03:00')
  }
  const from = instant(start),
    until = instant(end)
  if (from < Date.now()) fail(400, 'Выберите время начала в будущем.')
  if (until <= from) fail(400, 'Окончание должно быть позже начала.')
  return [from, until]
}

export function createApp(pool) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.static(file('./public')))
  app.get('/', async (_, res) => {
    res.type('html').send(await readFile(new URL('./public/index.html', import.meta.url)))
  })
  if (process.env.VERCEL) app.set('trust proxy', 1)
  for (const [url, path] of Object.entries(browserModules)) {
    app.get('/lib/' + url, (_, res) => res.sendFile(file('node_modules/' + path), { maxAge: '1d' }))
  }

  const day = 86400000
  app.use('/api', express.json({ limit: '8kb' }), async (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['GET', 'HEAD'].includes(req.method) && (!req.is('application/json') || !req.body))
      fail(400, 'Ожидается запрос в формате JSON.')
    const token = req.headers.cookie?.match(/(?:^|;\s*)vysota=([a-f0-9]{64})(?:;|$)/)?.[1]
    req.token = token
    if (token) {
      const { rows } = await pool.query(
        'SELECT u.id, u.login FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires_at > now()',
        [token],
      )
      req.user = rows[0]
    }
    next()
  })

  app.get('/api/places', async (req, res) => {
    const times =
      req.query.start === undefined && req.query.end === undefined ? [null, null] : interval(req.query)
    const result = await pool.query(
      `
      SELECT z.id, z.name, json_agg(json_build_object(
        'id', s.id, 'code', s.code, 'busy', $1::timestamptz IS NOT NULL AND EXISTS (
          SELECT 1 FROM bookings b WHERE b.seat_id = s.id AND b.cancelled_at IS NULL
          AND tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange($1,$2,'[)')
        )) ORDER BY s.code) AS seats
      FROM zones z JOIN seats s ON s.zone_id = z.id
      GROUP BY z.id ORDER BY z.id`,
      times,
    )
    res.json(result.rows)
  })

  app.post('/api/session', async (req, res) => {
    const { login, password, register } = req.body
    const username = typeof login === 'string' ? login.trim() : ''
    if (
      username.length < 3 ||
      username.length > 64 ||
      typeof password !== 'string' ||
      password.length < 6 ||
      (register && bcrypt.truncates(password))
    )
      fail(400, 'Логин от 3 до 64 знаков. Пароль от 6 знаков, до 72 байт.')
    let user
    if (register === true) {
      const hash = await bcrypt.hash(password, 11)
      const created = await pool.query(
        'INSERT INTO users (login, password_hash) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id, login',
        [username, hash],
      )
      user = created.rows[0]
      if (!user) fail(409, 'Такой логин уже занят. Войдите или выберите другой.')
    } else {
      const result = await pool.query('SELECT id, login, password_hash FROM users WHERE login=$1', [
        username,
      ])
      const row = result.rows[0]
      if (!row || !(await bcrypt.compare(password, row.password_hash)))
        fail(401, 'Проверьте логин и пароль.')
      user = { id: row.id, login: row.login }
    }
    const token = randomBytes(32).toString('hex')
    await pool.query(
      `WITH removed AS (
        DELETE FROM sessions WHERE token=$1 OR expires_at <= now()
      )
      INSERT INTO sessions(token, user_id, expires_at) VALUES ($2, $3, now() + interval '24 hours')`,
      [req.token, token, user.id],
    )
    res.cookie('vysota', token, { httpOnly: true, sameSite: 'strict', maxAge: day, secure: req.secure })
    res.json({ login: user.login })
  })

  app.delete('/api/session', async (req, res) => {
    if (req.token) await pool.query('DELETE FROM sessions WHERE token=$1', [req.token])
    res.clearCookie('vysota', { httpOnly: true, sameSite: 'strict', secure: req.secure }).json({})
  })

  app.get('/api/account', async (req, res) => {
    if (!req.user) return res.json(null)
    const { rows } = await pool.query(
      `
      SELECT b.id, z.name, s.code, b.starts_at, b.ends_at, b.cancelled_at
      FROM bookings b JOIN seats s ON s.id=b.seat_id JOIN zones z ON z.id=s.zone_id
      WHERE b.user_id=$1 ORDER BY b.starts_at DESC`,
      [req.user.id],
    )
    res.json({ login: req.user.login, bookings: rows })
  })

  app.use('/api/bookings', (req, res, next) => {
    if (!req.user) fail(401, 'Войдите в аккаунт.')
    next()
  })

  app.post('/api/bookings', async (req, res) => {
    const [start, end] = interval(req.body)
    const { seat } = req.body
    if (!Number.isSafeInteger(seat) || seat < 1 || seat > 2147483647) fail(400, 'Выберите место.')
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const lock = await client.query('SELECT id FROM seats WHERE id=$1 FOR UPDATE', [seat])
      if (!lock.rowCount) fail(404, 'Место не найдено.')
      // PostgreSQL exclusion constraint arbitrates overlapping intervals across all clients.
      const { rows } = await client.query(
        `
        INSERT INTO bookings(user_id, seat_id, starts_at, ends_at)
        VALUES ($1, $2, $3, $4) RETURNING id`,
        [req.user.id, seat, start, end],
      )
      await client.query('COMMIT')
      res.status(201).json(rows[0])
    } catch (error) {
      await client.query('ROLLBACK')
      if (error.code === '23P01') fail(409, 'Это место уже заняли. Выберите другое место или время.')
      throw error
    } finally {
      client.release()
    }
  })

  app.delete('/api/bookings/:id', async (req, res) => {
    if (!/^\d{1,9}$/.test(req.params.id)) fail(400, 'Неверный номер брони.')
    const result = await pool.query(
      `
      UPDATE bookings SET cancelled_at=now() WHERE id=$1 AND user_id=$2
      AND cancelled_at IS NULL AND ends_at > now()`,
      [req.params.id, req.user.id],
    )
    if (!result.rowCount) fail(404, 'Активная бронь не найдена.')
    res.json({})
  })

  app.use((err, req, res, next) => {
    if (err.status >= 400 && err.status < 500)
      return res.status(err.status).json({ message: err.type ? 'Проверьте данные.' : err.message })
    console.error(err.code || err.message)
    res.status(503).json({ message: 'Сервис временно недоступен. Попробуйте ещё раз.' })
  })
  return app
}

function createPool() {
  const pool = new Pool(
    process.env.DATABASE_URL
      ? { connectionString: process.env.DATABASE_URL }
      : { database: 'plaza24', host: process.env.PGHOST || '127.0.0.1' },
  )
  pool.on('error', (error) => console.error(error.message))
  return pool
}

const pool = createPool()
const app = createApp(pool)

if (!process.env.VERCEL && process.argv[1] && resolve(process.argv[1]) === file('server.js')) {
  await pool.query(await readFile(file('sessions.sql'), 'utf8'))
  const port = Number(process.env.PORT || 3024)
  app.listen(port, '127.0.0.1', () => console.log('Высота · http://127.0.0.1:' + port))
}

export default app
