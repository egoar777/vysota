export const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const running = new Set()
const easeOut = 'cubic-bezier(.22, 1, .36, 1)'

// A single unchanged frame is common between wheel ticks and on slow GPUs.
// Don't delay successive texture uploads when the document is already still.
let idleAfter = 0
window.addEventListener('scroll', () => { idleAfter = performance.now() + 140 }, { passive: true })
export async function waitForScroll() {
  while (performance.now() < idleAfter) {
    await new Promise((resolve) => setTimeout(resolve, idleAfter - performance.now()))
    // Let pending compositor scroll events run before starting a large upload.
    await new Promise(requestAnimationFrame)
  }
}

// Ease discrete wheel steps on the real document. Leave precision gestures,
// browser zoom, nested scrollers and keyboard navigation to the browser.
export function smoothWheel() {
  const enabled = matchMedia('(any-pointer: fine) and (prefers-reduced-motion: no-preference)')
  let frame = null, target, position, previous, precisionUntil = 0
  function stop() {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
  }
  function step(now) {
    const y = window.scrollY
    if (Math.abs(y - position) > 1) return stop()
    const dt = Math.max(0, now - previous)
    previous = now
    // Exponential decay gives the same travel time on 60 and 120 Hz screens.
    const remaining = (target - position) * Math.exp(-dt / 72)
    const done = Math.abs(remaining) < 0.75
    position = done ? target : target - remaining
    window.scrollTo({ top: position, behavior: 'instant' })
    frame = done ? null : requestAnimationFrame(step)
  }
  function wheel(event) {
    const { deltaMode, deltaX, deltaY } = event
    const now = performance.now()
    if (deltaMode === 0 && (deltaX || Math.abs(deltaY) < 40 || !Number.isInteger(deltaY))) {
      precisionUntil = now + 160
    }
    if (
      !event.cancelable || event.defaultPrevented || !deltaY || deltaX || now < precisionUntil ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      event.target.closest?.('dialog, input, select, textarea, [contenteditable], .seat-scroll.enlarged, header.open')
    ) return stop()
    const delta = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? innerHeight : 1)
    const y = window.scrollY
    // Reverse immediately without first travelling through the pending distance.
    const base = frame !== null && (target - y) * delta > 0 ? target : y
    const max = document.documentElement.scrollHeight - innerHeight
    target = Math.max(0, Math.min(max, base + delta))
    if (target === y) return stop()
    event.preventDefault()
    if (frame === null) {
      previous = now
      position = y
      frame = requestAnimationFrame(step)
    }
  }
  function sync() {
    stop()
    if (enabled.matches) window.addEventListener('wheel', wheel, { passive: false })
    else window.removeEventListener('wheel', wheel)
  }
  enabled.addEventListener('change', sync)
  sync()
  for (const type of ['pointerdown', 'keydown', 'hashchange', 'pagehide', 'blur']) {
    window.addEventListener(type, stop, { capture: true, passive: true })
  }
}

// Keep short transitions on the compositor even as a 3D scene initializes.
export function animate(element, frames, options) {
  if (reduced.matches) return
  const animation = element.animate(frames, { easing: easeOut, ...options })
  running.add(animation)
  animation.onfinish = animation.oncancel = () => running.delete(animation)
  return animation
}

function intro() {
  const pending = document.documentElement.classList.contains('intro')
  document.documentElement.classList.remove('intro')
  if (!pending || reduced.matches || !window.gsap || scrollY > 0) return
  return gsap.timeline({ defaults: { ease: 'power3.out', clearProps: 'transform,opacity' } })
    .from('.photos img', { scale: 1.075, ease: 'power2.out', duration: 1.55 }, 0)
    .from('.hero-copy .location-tag', { y: 12, opacity: 0, duration: 0.62 }, 0)
    .from('h1 span span', { yPercent: 110, duration: 0.92, stagger: 0.1 }, 0.04)
    .from('.hero-actions', { y: 20, opacity: 0, duration: 0.7 }, 0.28)
    .from('.hero-foot', { y: 14, opacity: 0, duration: 0.72 }, 0.38)
}

function revealSections() {
  // Observe the actual elements. The photo and form change rows on mobile,
  // and expanding an accordion can move every section below it.
  const observer = new IntersectionObserver((entries) => {
    let order = 0
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const el = entry.target
      observer.unobserve(el)
      // Leave restored positions, instant jumps and keyboard focus untouched.
      if (entry.boundingClientRect.top < innerHeight * 0.3 || el.matches(':focus-within')) continue
      const preview = el.matches('.preview')
      const distance = el.matches('h2') ? 36 : 20
      animate(el, [
        { opacity: 0, translate: '0 ' + distance + 'px', scale: preview ? 0.965 : 1 },
        { opacity: 1, translate: 'none', scale: 1 },
      ], {
        duration: preview ? 900 : 720,
        delay: Math.min(order++ * 55, 180),
        fill: 'backwards',
      })
    }
  }, { rootMargin: '0px 0px 12px' })
  const targets = document.querySelectorAll(
    '.preview, .space-copy h2, .option, .tower-copy > *, .plan-copy > *, ' +
    '.booking-copy h2, .fields, .note, .chart, #continue, .location-copy > *, footer',
  )
  for (const el of targets) {
    if (el.getBoundingClientRect().top >= innerHeight) observer.observe(el)
  }
  return observer
}

export function initMotion() {
  smoothWheel()
  if (window.gsap && window.ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger)
    document.fonts.ready.then(() => ScrollTrigger.refresh())
  }
  const opening = intro()
  let observer = reduced.matches ? null : revealSections()
  reduced.addEventListener('change', () => {
    if (!reduced.matches) {
      observer = revealSections()
      return
    }
    opening?.progress(1)
    observer?.disconnect()
    for (const animation of running) animation.finish()
  })
}

// Keep a photograph visible until the first frame of the tour is ready.
export function showWalkCover(id) {
  const cover = document.querySelector('#walk-cover')
  const image = document.documentElement.dataset.theme === 'dark'
    ? 'walk-night-' + id
    : { 1: 'hall', 2: 'walk-2', 3: 'walk-3', 4: 'walk-4' }[id] || 'reception'
  cover.src = '/images/' + image + '.webp'
  cover.classList.toggle('reception', image === 'reception' || id === 'lobby')
  document.querySelector('#walk').setAttribute('aria-busy', 'true')
  document.querySelector('#walk-state').textContent = 'Загружаем этаж…'
}
