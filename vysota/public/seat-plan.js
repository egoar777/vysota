import * as THREE from 'three'
import { chairs } from './layout.js'
import { rotateByDrag, observeView } from './scene-kit.js'

// Booking has its own camera. The tour and the floor overview keep their
// viewpoints, while all three views share the same model, lighting and GPU.
export function seatPlan(renderer, scene, repaint) {
  const canvas = document.querySelector('#seat-plan')
  const context = canvas.getContext('2d')
  if (!context) return null
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 180)
  const point = new THREE.Vector3()
  const positions = new Map()
  for (const { code, x, z, tableZ } of chairs()) {
    // Lift the label clear of the worktop towards the backrest.
    const offset = tableZ === undefined ? 0 : 0.22 * Math.sign(z - tableZ)
    positions.set(code, [x, 0.78, z + offset])
  }
  const views = {
    // centre x/z, width, elevation, initial rotation
    1: [0, 1.675, 17.2, 0.93, -0.13],
    2: [-12, 2.5, 7.4, 1.36, -0.18],
    3: [12, 7.5, 7.2, 1.19, -0.23],
    4: [-2.4, 10.65, 6.35, 1.23, -0.19],
  }
  let zone, angle, dirty, projectPins, inView
  let pins = []
  function turn(delta) {
    // Keep every numbered chair in frame, even on a phone.
    const limit = zone === 1 ? 0.21 : 0.55
    const next = THREE.MathUtils.clamp(angle - delta, -limit, limit)
    if (angle === next) return
    angle = next
    dirty = true
    repaint()
  }
  new ResizeObserver(repaint).observe(canvas)
  // Avoid a second 3D render and canvas readback while viewing the floor above.
  observeView(canvas, (visible) => {
    inView = visible
    if (inView) repaint()
  }, '160px')
  rotateByDrag(canvas, (delta) => turn(delta * 0.32), {
    enabled: () => canvas.clientWidth <= canvas.closest('.seat-scroll').clientWidth,
  })
  canvas.onkeydown = (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    turn(event.key === 'ArrowLeft' ? -0.08 : 0.08)
  }
  return {
    invalidate() {
      dirty = true
    },
    show(id, buttons) {
      if (zone !== id) {
        zone = id
        angle = views[id][4]
        dirty = true
      }
      projectPins = true
      pins = [...buttons].map(([code, button]) => ({ button, position: positions.get(code) }))
      repaint()
    },
    draw() {
      if (!inView || !zone || !canvas.clientWidth) return
      const [x, z, span, elevation] = views[zone]
      const aspect = canvas.clientWidth / canvas.clientHeight
      const width = Math.min(1960, Math.round(canvas.clientWidth * 2))
      const height = Math.round(width / aspect)
      const redraw = dirty || canvas.width !== width || canvas.height !== height
      if (redraw) {
        camera.left = -span / 2
        camera.right = span / 2
        camera.top = span / (2 * aspect)
        camera.bottom = -camera.top
        camera.position.set(
          x + 60 * Math.sin(angle) * Math.cos(elevation),
          0.78 + 60 * Math.sin(elevation),
          z + 60 * Math.cos(angle) * Math.cos(elevation),
        )
        camera.lookAt(x, 0.78, z)
        camera.updateProjectionMatrix()
        // Copy this view before the renderer draws the main plan in the same frame.
        renderer.render(scene, camera)
        if (canvas.width !== width) canvas.width = width
        if (canvas.height !== height) canvas.height = height
        context.clearRect(0, 0, width, height)
        context.drawImage(renderer.domElement, 0, 0, width, height)
        dirty = false
        projectPins = true
      }
      if (!projectPins) return
      projectPins = false
      for (const { button, position } of pins) {
        point.set(...position).project(camera)
        button.style.setProperty('--pin-x', (1 + point.x) * 50 + '%')
        button.style.setProperty('--pin-y', (1 - point.y) * 50 + '%')
      }
      return redraw
    },
  }
}
