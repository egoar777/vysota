// Only automatic mode follows the visitor's clock. Booking stays on Minsk time.
export function isNight(now, mode = 'auto') {
  if (mode !== 'auto') return mode === 'dark'
  const hour = now.getHours()
  return hour < 7 || hour >= 19
}

export function watchTowerTime(section, reduced, onTheme) {
  const views = new Map()
  let timer, frame, target, night, mode

  function paint(value) {
    night = value
    section.style.setProperty('--night', value)
    for (const update of views.values()) update(value)
  }

  function visible(element) {
    const bounds = element.getBoundingClientRect()
    return bounds.bottom > 0 && bounds.top < innerHeight
  }

  function sync() {
    clearTimeout(timer)
    const now = new Date()
    const preference = document.documentElement?.dataset.mode ?? 'auto'
    const next = Number(isNight(now, preference))
    // Apply manual selections immediately, even when a timed fade is running.
    if (mode !== preference) {
      cancelAnimationFrame(frame)
      frame = null
      mode = preference
      target = next
      onTheme?.(next ? 'dark' : 'light')
      paint(next)
    }
    if (document.hidden) {
      cancelAnimationFrame(frame)
      frame = null
      return
    }

    // Align with the next wall-clock minute, including after a time zone change.
    if (mode === 'auto') timer = setTimeout(sync, 60000 - now.getSeconds() * 1000 - now.getMilliseconds())
    if (frame != null) {
      if (next === target && !reduced.matches) return
      cancelAnimationFrame(frame)
      frame = null
    }
    if (target !== next) {
      target = next
      onTheme?.(next ? 'dark' : 'light')
    }
    if (night === next) return
    if (reduced.matches) return paint(target)
    // A direct link to the walk can leave the facade far outside the viewport.
    if (!visible(section) && ![...views.keys()].some(visible)) return paint(target)

    const from = night
    const start = performance.now()
    function tick(time) {
      const progress = Math.max(0, Math.min(1, (time - start) / 4000))
      const ease = (1 - Math.cos(Math.PI * progress)) / 2
      paint(progress === 1 ? target : from + (target - from) * ease)
      frame = progress < 1 ? requestAnimationFrame(tick) : null
    }
    frame = requestAnimationFrame(tick)
  }

  document.addEventListener('visibilitychange', sync)
  document.addEventListener('modechange', sync)
  window.addEventListener('pageshow', sync)
  window.addEventListener('focus', sync)
  reduced.addEventListener('change', sync)
  sync()

  // The sky and static images stay synchronized even if WebGL is unavailable.
  return function bindLighting(update, element = section) {
    if (!update) return views.delete(element)
    views.set(element, update)
    update(night)
  }
}
