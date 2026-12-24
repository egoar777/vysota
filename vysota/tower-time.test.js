import test from 'node:test'
import assert from 'node:assert/strict'
import { isNight, watchTowerTime } from './public/tower-time.js'

const local = (hour, minute = 0, second = 0) => new Date(2026, 11, 19, hour, minute, second)

test('Башня использует часы устройства, включая границы дня и полночь', () => {
  assert.equal(isNight(local(6, 59, 59)), true)
  assert.equal(isNight(local(7)), false)
  assert.equal(isNight(local(18, 59, 59)), false)
  assert.equal(isNight(local(19)), true)
  assert.equal(isNight(local(0)), true)
})

function clock(t, start) {
  const timers = t.mock.timers
  timers.enable({ apis: ['Date', 'setTimeout'], now: +start })
  t.mock.method(performance, 'now', () => Date.now())
  const browser = {
    document: new EventTarget(),
    window: new EventTarget(),
    innerHeight: 800,
    requestAnimationFrame: (draw) => setTimeout(() => draw(performance.now()), 16),
    cancelAnimationFrame: clearTimeout,
  }
  Object.assign(globalThis, browser)
  t.after(() => {
    for (const key of Object.keys(browser)) delete globalThis[key]
  })
  return timers
}

test('Ручной выбор синхронизирует тему и 3D, автоматический режим возвращает расписание', (t) => {
  const timers = clock(t, local(12))
  document.documentElement = { dataset: { mode: 'dark' } }
  const themes = []
  const section = {
    style: { setProperty() {} },
    getBoundingClientRect: () => ({ top: 0, bottom: 800 }),
  }
  const bind = watchTowerTime(section, new EventTarget(), (theme) => themes.push(theme))
  let lighting
  bind((value) => (lighting = value))
  function choose(mode) {
    document.documentElement.dataset.mode = mode
    document.dispatchEvent(new Event('modechange'))
  }
  assert.equal(lighting, 1)
  choose('light')
  timers.setTime(+local(23))
  window.dispatchEvent(new Event('focus'))
  assert.equal(lighting, 0)
  choose('auto')
  assert.equal(lighting, 1)
  timers.setTime(+local(31))
  window.dispatchEvent(new Event('pageshow'))
  timers.tick(2000)
  assert.ok(lighting > 0 && lighting < 1)
  choose('dark')
  timers.tick(60000)
  assert.equal(lighting, 1)
  assert.deepEqual(themes, ['dark', 'light', 'dark', 'light', 'dark'])
})

test('Открытая вкладка меняет освещение и синхронизируется после сна', (t) => {
  const timers = clock(t, local(18, 59, 59))
  let sky, model
  const section = {
    style: { setProperty: (_, value) => (sky = value) },
    getBoundingClientRect: () => ({ top: 0, bottom: 800 }),
  }
  const reduced = new EventTarget()
  const bind = watchTowerTime(section, reduced)
  bind((value) => (model = value))
  assert.equal(sky, 0)
  timers.tick(1000)
  timers.tick(2000)
  assert.ok(Math.abs(sky - 0.5) < 0.001)
  assert.equal(model, sky)
  timers.tick(2000)
  assert.equal(model, 1)

  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  timers.setTime(+local(24 + 8))
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  timers.tick(1000)
  assert.ok(model > 0 && model < 1)
  reduced.matches = true
  reduced.dispatchEvent(new Event('change'))
  assert.equal(model, 0)
  bind(null)
  timers.setTime(+local(24 + 20))
  window.dispatchEvent(new Event('pageshow'))
  assert.equal(sky, 1)
  assert.equal(model, 0)
})

test('Прямой вход в тур сохраняет плавный переход, даже если башня за экраном', (t) => {
  const timers = clock(t, local(6, 59, 59))
  const section = {
    style: { setProperty() {} },
    getBoundingClientRect: () => ({ top: 1200, bottom: 2000 }),
  }
  const walk = { getBoundingClientRect: () => ({ top: 0, bottom: 800 }) }
  const bind = watchTowerTime(section, new EventTarget())
  let room, tower
  bind((value) => (room = value), walk)
  assert.equal(room, 1)
  timers.tick(1000)
  timers.tick(2000)
  assert.ok(Math.abs(room - 0.5) < 0.001)
  // A lazy facade can finish loading (or fail) during the walk.
  bind((value) => (tower = value))
  assert.equal(tower, room)
  bind(null)
  timers.tick(2000)
  assert.equal(room, 0)
  timers.setTime(+local(19))
  window.dispatchEvent(new Event('focus'))
  timers.tick(2000)
  assert.ok(Math.abs(room - 0.5) < 0.001)
  timers.tick(2000)
  assert.equal(room, 1)
  bind(null, walk)
  timers.setTime(+local(32))
  window.dispatchEvent(new Event('pageshow'))
  assert.equal(room, 1)
  bind((value) => (room = value), walk)
  assert.equal(room, 0)
})
