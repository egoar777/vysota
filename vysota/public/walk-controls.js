const movementKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
])

export function walkControls({ modal, canvas, destination, stick, active, look, repaint }) {
  const keys = new Set()
  const thumb = stick.firstElementChild
  let drag,
    stickPointer,
    ahead = 0,
    sideways = 0

  function endLook() {
    if (!drag) return
    const { id } = drag
    drag = null
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }

  function endStick() {
    if (!stickPointer) return
    const { id } = stickPointer
    stickPointer = null
    ahead = sideways = 0
    thumb.style.transform = ''
    stick.classList.remove('held')
    if (stick.hasPointerCapture(id)) stick.releasePointerCapture(id)
    repaint()
  }

  function reset() {
    keys.clear()
    endLook()
    endStick()
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!active() || drag || e.button !== 0) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    drag.x = e.clientX
    drag.y = e.clientY
    const rate = e.pointerType === 'touch' ? 0.0065 : 0.004
    look(dx * rate, dy * rate)
  })

  function steer(e) {
    const dx = e.clientX - stickPointer.x
    const dy = e.clientY - stickPointer.y
    const distance = Math.hypot(dx, dy)
    const radius = stickPointer.radius
    const scale = distance > radius ? radius / distance : 1
    const strength = Math.max(0, (Math.min(distance / radius, 1) - 0.14) / 0.86)
    sideways = strength ? (dx / distance) * strength : 0
    ahead = strength ? (-dy / distance) * strength : 0
    thumb.style.transform = `translate(${dx * scale}px, ${dy * scale}px)`
    repaint()
  }

  stick.addEventListener('pointerdown', (e) => {
    if (!active() || stickPointer || e.button !== 0) return
    const rect = stick.getBoundingClientRect()
    stickPointer = {
      id: e.pointerId,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      radius: rect.width * 0.32,
    }
    e.preventDefault()
    stick.setPointerCapture(e.pointerId)
    stick.classList.add('held')
    steer(e)
  })
  stick.addEventListener('pointermove', (e) => {
    if (stickPointer?.id === e.pointerId) steer(e)
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, (e) => {
      if (drag?.id === e.pointerId) endLook()
    })
    stick.addEventListener(event, (e) => {
      if (stickPointer?.id === e.pointerId) endStick()
    })
  }

  modal.addEventListener('keydown', (e) => {
    if (
      !active() ||
      e.target === destination ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      !movementKeys.has(e.code)
    )
      return
    e.preventDefault()
    if (e.repeat) return
    keys.add(e.code)
    repaint()
  })
  window.addEventListener('keyup', (e) => {
    if (keys.delete(e.code)) repaint()
  })
  window.addEventListener('blur', reset)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset()
  })
  destination.addEventListener('focus', reset)

  return {
    reset,
    read() {
      const down = (key) => Number(keys.has(key))
      const up = Number(keys.has('KeyW') || keys.has('ArrowUp'))
      const back = Number(keys.has('KeyS') || keys.has('ArrowDown'))
      return {
        forward: ahead + up - back,
        lateral: sideways + down('KeyD') - down('KeyA'),
        turn: down('ArrowRight') - down('ArrowLeft'),
      }
    },
  }
}
