import test from 'node:test'
import assert from 'node:assert/strict'

// Drive the browser's wheel events and frame clock without a WebGL context.
async function page(t) {
  const media = Object.assign(new EventTarget(), { matches: true })
  const window = Object.assign(new EventTarget(), {
    scrollY: 0,
    scrollTo({ top }) { this.scrollY = Math.round(top) },
  })
  let now = 0, pending
  t.mock.method(performance, 'now', () => now)
  const browser = {
    window,
    document: { documentElement: { scrollHeight: 3000 } },
    innerHeight: 800,
    matchMedia: () => media,
    requestAnimationFrame(fn) {
      assert.equal(pending, undefined, 'Only one frame should be queued')
      pending = fn
      return 1
    },
    cancelAnimationFrame() { pending = undefined },
  }
  Object.assign(globalThis, browser)
  t.after(() => {
    for (const key of Object.keys(browser)) delete globalThis[key]
  })
  const { smoothWheel } = await import('./public/motion.js')
  smoothWheel()
  function wheel(deltaY, options = {}) {
    const event = new Event('wheel', { cancelable: true })
    window.dispatchEvent(Object.assign(event, { deltaMode: 0, deltaX: 0, deltaY }, options))
    return event.defaultPrevented
  }
  function advance(ms) {
    now += ms
    const step = pending
    pending = undefined
    step?.(now)
    return window.scrollY
  }
  return { window, media, wheel, advance }
}

test('Шаги колеса складываются, смена направления сразу меняет ход прокрутки', async (t) => {
  const { wheel, advance } = await page(t)
  assert.ok(wheel(120))
  const first = advance(16)
  assert.ok(first > 0 && first < 120)
  wheel(120)
  wheel(120)
  assert.equal(advance(600), 360)
  wheel(240)
  const turning = advance(48)
  wheel(-120)
  assert.ok(advance(16) < turning)
  assert.equal(advance(600), turning - 120)
  wheel(5000)
  assert.equal(advance(800), 2200)
  assert.equal(wheel(120), false)
})

test('Жесты, масштабирование и уменьшение движения сохраняют штатную прокрутку', async (t) => {
  const { wheel, advance, window, media } = await page(t)
  assert.equal(wheel(120, { ctrlKey: true }), false)
  assert.equal(wheel(120, { deltaX: 48 }), false)
  assert.equal(wheel(8), false)
  assert.equal(wheel(80), false)
  advance(200)
  wheel(240)
  const y = advance(32)
  window.dispatchEvent(new Event('keydown'))
  assert.equal(advance(500), y)
  wheel(120)
  media.matches = false
  media.dispatchEvent(new Event('change'))
  assert.equal(advance(500), y)
  assert.equal(wheel(120), false)
})
