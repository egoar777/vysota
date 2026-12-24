import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { createApp, interval } from './server.js'

const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
const hour = (from, to) => ({ start: tomorrow + 'T' + from, end: tomorrow + 'T' + to })
const visit = hour('09:00', '10:00')

test('минское время соответствует UTC+3', () => {
  const [start, end] = interval(visit)
  assert.equal(start.toISOString(), tomorrow + 'T06:00:00.000Z')
  assert.equal(end - start, 3600000)
})

test('проверка границ и календаря', () => {
  for (const data of [
    hour('10:00', '09:00'),
    hour('10:00', '10:00'),
    hour('24:01', '25:01'),
    { start: '2025-01-01T10:00', end: visit.end },
    { start: '2099-02-29T10:00', end: '2099-03-01T10:00' },
    {},
  ])
    assert.throws(() => interval(data), { status: 400 })
})

test('брони в PostgreSQL', async (t) => {
  const connection = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : { database: 'plaza24', host: process.env.PGHOST || '127.0.0.1' }
  const schema = 'vysota_test_' + randomBytes(10).toString('hex')
  const admin = new Pool(connection)
  const pool = new Pool({ ...connection, options: '-c search_path=' + schema + ',public' })
  const server = createApp(pool).listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    await pool.end()
    try {
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    } finally {
      await admin.end()
    }
  })
  await once(server, 'listening')
  await admin.query('CREATE SCHEMA ' + schema)
  assert.equal((await pool.query('select current_schema')).rows[0].current_schema, schema)
  await pool.query(await readFile(new URL('database.sql', import.meta.url), 'utf8'))
  await pool.query(await readFile(new URL('sessions.sql', import.meta.url), 'utf8'))
  const url = 'http://127.0.0.1:' + server.address().port + '/api/'
  const send = (path, cookie = '', body, method = body ? 'POST' : 'GET') =>
    fetch(url + path, {
      method,
      headers: { cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const login = async (login) => {
    const res = await send('session', '', { login, password: 'session-test', register: true })
    assert.equal(res.status, 200)
    return res.headers.get('set-cookie').split(';')[0]
  }
  const people = await Promise.all(['one', 'two'].map(login))
  const request = { ...visit, seat: 1 }
  const check = () => send('places?' + new URLSearchParams(visit)).then((r) => r.json())
  await t.test('каталог, доступ без авторизации и проверка места', async () => {
    const data = await check()
    assert.deepEqual(
      data.map((z) => z.seats.length),
      [36, 4, 1, 1],
    )
    assert.equal((await send('bookings', '', request)).status, 401)
    assert.equal((await send('bookings', people[0], { ...request, seat: 999 })).status, 404)
  })
  let winner, loser, id
  await t.test('подтверждается только одна из двух одновременных броней', async () => {
    const pair = await Promise.all(people.map((person) => send('bookings', person, request)))
    assert.deepEqual(pair.map((r) => r.status).sort(), [201, 409])
    const index = pair.findIndex((r) => r.status === 201)
    id = (await pair[index].json()).id
    winner = people[index]
    loser = people[1 - index]
    assert.equal((await check())[0].seats[0].busy, true)
    assert.equal((await (await send('account', loser)).json()).bookings.length, 0)
    assert.equal((await (await send('account', winner)).json()).bookings.length, 1)
  })
  await t.test('пересечение запрещено, смежный интервал доступен', async () => {
    const reserve = (a, b) => send('bookings', loser, { seat: 1, ...hour(a, b) })
    assert.equal((await reserve('09:59', '10:30')).status, 409)
    assert.equal((await reserve('10:00', '11:00')).status, 201)
  })
  await t.test('отмена своей брони и повторный выбор места', async () => {
    const cancel = (who) => send('bookings/' + id, who, {}, 'DELETE')
    assert.equal((await cancel(loser)).status, 404)
    assert.equal((await cancel(winner)).status, 200)
    assert.equal((await check())[0].seats[0].busy, false)
    assert.equal((await send('bookings', loser, request)).status, 201)
  })

  await t.test('сессия работает в другом экземпляре сервера и завершается при выходе', async () => {
    const other = createApp(pool).listen(0, '127.0.0.1')
    try {
      await once(other, 'listening')
      const headers = { cookie: people[0], 'Content-Type': 'application/json' }
      const account = 'http://127.0.0.1:' + other.address().port + '/api/account'
      assert.equal((await (await fetch(account, { headers })).json()).login, 'one')
      assert.equal((await send('session', people[0], {}, 'DELETE')).status, 200)
      assert.equal(await (await fetch(account, { headers })).json(), null)
    } finally {
      other.close()
    }
  })
})
