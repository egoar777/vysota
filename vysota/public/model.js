import { seatPlan } from './seat-plan.js'
import * as THREE from 'three'
import { viewport, rotateByDrag, readModel, scrollCamera, observeView } from './scene-kit.js'
import { prepareOffice, makeView } from './office.js'
import { walkRenderer } from './optics.js'
import { walkControls } from './walk-controls.js'
import { markers, stops, chairs, aisle, free, nearestZone } from './layout.js'
import { showWalkCover } from './motion.js'

const $ = (selector) => document.querySelector(selector)

export async function mount(root, spaces, selectZone, reduced, book) {
  const host = $('.model-canvas'),
    status = $('#plan-state')
  const renderer = viewport(host),
    canvas = renderer.domElement
  const scene = new THREE.Scene()
  const plan = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 180)
  const eye = new THREE.PerspectiveCamera(69, 1, 0.04, 110)
  const [office, grid] = await Promise.all([
    readModel('Floor24', status),
    fetch('/models/walk.bin').then(async (response) => {
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.length !== 51200) throw Error('Неверные данные Walk24')
      return bytes
    }),
  ])
  const environment = await prepareOffice(scene, office, renderer, status)
  let night = Number(document.documentElement.dataset.theme === 'dark')
  environment.inside(false, night)
  await Promise.all([renderer.compileAsync(scene, plan), night && environment.prepareLights()])
  const optics = walkRenderer(renderer, scene, eye)
  const modal = $('#walk'),
    destination = $('#destination'),
    walkHost = $('#walk-view')
  const trip = $('#tour-book')
  const tripLabel = trip.querySelector('span')
  let preparing, walkReady = false
  let width,
    height,
    frame,
    selected = 1,
    inside = false,
    used = false,
    sky,
    seat,
    still
  let zoom = 0,
    flight,
    angle = -0.31,
    centerX = 0,
    centerZ = 0
  let x = 0,
    z = 0,
    yaw = 0,
    pitch = 0,
    previous,
    speed = 0
  const pins = spaces.map((space, i) => {
    const node = document.createElement('button')
    node.className = 'pin'
    node.dataset.id = space.id
    node.textContent = space.id
    node.setAttribute('aria-label', space.title)
    node.onclick = () => selectZone(space, true)
    $('#labels').append(node)
    return { node, position: new THREE.Vector3(...markers[i]) }
  })
  let meetingChair = 0
  const seats = chairs().map((chair) => {
    const node = document.createElement('button')
    node.className = 'place-pin'
    node.textContent = chair.code.slice(2)
    if (chair.zone === 3) node.textContent = String(++meetingChair)
    const seatName = chair.zone === 3 ? 'Кресло ' + meetingChair + ' в переговорной' : chair.code
    node.title = seatName + ' · Вид с места'
    node.setAttribute('aria-label', node.title)
    node.setAttribute('aria-haspopup', 'dialog')
    node.onclick = () => {
      selectZone(spaces[chair.zone - 1])
      modal.showModal()
      walk(String(chair.zone), chair)
    }
    $('#labels').append(node)
    return { node, position: new THREE.Vector3(chair.x, 0.92, chair.z), zone: chair.zone }
  })
  const position = new THREE.Vector3()
  function project(pin, visible) {
    if (!visible) {
      if (!pin.node.hidden) pin.node.hidden = true
      return
    }
    position.copy(pin.position).project(plan)
    const u = ((position.x + 1) * width) / 2,
      v = ((1 - position.y) * height) / 2
    const clipped = u < 15 || v < 15 || u > width - 15 || v > height - 15
    if (pin.node.hidden !== clipped) pin.node.hidden = clipped
    if (clipped) return
    pin.node.style.translate = `${u}px ${v}px`
  }

  const labels = $('#labels')
  const overview = root.querySelector('[data-zoom="0"]')
  const bookingPlan = seatPlan(renderer, scene, requestDraw)
  // Both views use this renderer. Rotating a seat map shouldn't require a
  // second full render of the floor when it's outside the viewport.
  let planVisible = false, planDirty = true
  const visibility = observeView(host, (inView) => {
    planVisible = inView
    if (planVisible && planDirty) requestDraw()
  }, '24px 0px 160px')
  host.addEventListener('rendererror', () => visibility.disconnect(), { once: true })
  function drawPlan(t) {
    // The seat map only overwrites this canvas when its camera actually renders.
    if (bookingPlan?.draw()) planDirty = true
    if (!planVisible || !planDirty) return
    planDirty = false
    if (flight) {
      const progress = reduced.matches ? 1 : Math.min(1, Math.max(0, (t - flight.start) / 610))
      const mix = progress * progress * (3 - 2 * progress)
      ;[centerX, centerZ, angle, zoom] = flight.to.map((end, i) =>
        THREE.MathUtils.lerp(flight.from[i], end, mix),
      )
      if (progress < 1) repaint()
      else {
        flight = null
        labels.classList.remove('moving')
      }
    }
    const aspect = width / height
    const elevation = THREE.MathUtils.lerp(0.78, 1.26, THREE.MathUtils.smoothstep(zoom, 0, 1))
    const wide = Math.max(42, 33 * aspect)
    const hall = Math.max(17.2, 14 * aspect)
    const room = Math.max(6.7, 6.6 * aspect)
    // Interpolate magnification by ratio so the camera doesn't brake abruptly
    // as it passes the hall scale on the way to an individual room.
    const span = zoom <= 1 ? wide * (hall / wide) ** zoom : hall * (room / hall) ** (zoom - 1)
    plan.left = -span / 2
    plan.right = span / 2
    plan.top = span / (2 * aspect)
    plan.bottom = -plan.top
    plan.position.set(
      centerX + 60 * Math.sin(angle) * Math.cos(elevation),
      60 * Math.sin(elevation),
      centerZ + 60 * Math.cos(angle) * Math.cos(elevation),
    )
    plan.lookAt(centerX, 0.95, centerZ)
    plan.updateProjectionMatrix()
    const start = performance.now()
    renderer.render(scene, plan)
    const close = zoom >= 0.9
    for (const pin of pins) project(pin, !close)
    for (const pin of seats) project(pin, close && pin.zone === selected)
    const hideOverview = zoom < 0.02 && !flight
    if (overview.hidden !== hideOverview) overview.hidden = hideOverview
    if (!status.hidden) {
      status.hidden = true
      root.classList.add('ready')
      scrollCamera(host, root, 'center center', start, followScroll, [host, labels])
    }
  }
  function followScroll(progress) {
    const next = -0.31 - (1 - progress) * 0.38
    if (used || inside || next === angle) return
    angle = next
    repaint()
  }
  function flyTo(cx, cz, rotation, level) {
    used = true
    labels.classList.add('moving')
    // Always take the shortest arc, including after several manual turns.
    const delta = rotation - angle
    flight = {
      start: performance.now(),
      from: [centerX, centerZ, angle, zoom],
      to: [cx, cz, angle + Math.atan2(Math.sin(delta), Math.cos(delta)), level],
    }
    repaint()
  }
  function focusZone(id) {
    const [u, , v] = markers[id - 1]
    flyTo(u, id === 1 ? 1.67 : v, 0, id === 1 ? 1 : 2)
  }
  function reset() {
    flyTo(0, 0, -0.31, 0)
  }
  function currentZone() {
    return seat?.zone || nearestZone(x, z) || selected
  }
  function updateTrip() {
    const id = currentZone()
    const label = id === 3 || id === 4 ? 'Выбрать время' : seat ? 'Выбрать ' + seat.code : 'Выбрать место'
    if (tripLabel.textContent !== label) tripLabel.textContent = label
    const accessible = label + ' · ' + spaces[id - 1].title
    if (trip.getAttribute('aria-label') !== accessible) trip.setAttribute('aria-label', accessible)
  }
  function stand(transition = true) {
    if (!seat) return
    if (transition) dissolve()
    // Step into the aisle behind this chair. The baked grid is checked for
    // all 49 exit points, including the two ends of the meeting table.
    ;[x, z] = aisle(seat)
    seat = null
    $('#stand').hidden = true
    updateTrip()
  }
  function move(t) {
    const { forward, lateral, turn } = controls.read()
    const strength = Math.hypot(forward, lateral)
    if (!strength) speed = 0
    if (!strength && !turn) {
      previous = undefined
      return false
    }

    const dt = previous === undefined ? 1 / 60 : THREE.MathUtils.clamp((t - previous) / 1000, 0, 0.1)
    previous = t
    clearStill()
    yaw += dt * 1.72 * turn
    if (!strength) return true

    stand(false)
    const targetSpeed = 2.45 * Math.min(1, strength)
    speed = reduced.matches ? targetSpeed : Math.min(targetSpeed, speed + 28 * dt)
    const stride = (speed * dt) / strength
    const du = (forward * Math.sin(yaw) + lateral * Math.cos(yaw)) * stride
    const dv = (-forward * Math.cos(yaw) + lateral * Math.sin(yaw)) * stride
    const steps = Math.max(1, Math.ceil(Math.hypot(du, dv) / 0.025))
    for (let k = 0; k < steps; k++) {
      const nextX = x + du / steps
      const nextZ = z + dv / steps
      const canMoveX = free(grid, nextX, z)
      const canMoveZ = free(grid, x, nextZ)
      // Try the diagonal first, then slide along the obstacle without cutting through corners.
      if ((canMoveX || canMoveZ) && free(grid, nextX, nextZ)) {
        x = nextX
        z = nextZ
      } else if (canMoveX && (!canMoveZ || Math.abs(du) >= Math.abs(dv))) x = nextX
      else if (canMoveZ) z = nextZ
      else break
    }
    updateTrip()
    return true
  }
  function draw(t) {
    frame = null
    if (!canvas.isConnected) return
    if (!inside) return drawPlan(t)
    if (!walkReady) return
    const moving = move(t)
    environment.door(x, z)
    eye.position.set(x, seat ? 1.19 : 1.52, z)
    eye.rotation.set(pitch, -yaw, 0, 'YXZ')
    optics.draw()
    if (modal.hasAttribute('aria-busy')) {
      modal.removeAttribute('aria-busy')
      $('#walk-state').textContent = ''
    }
    if (moving) repaint()
  }
  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function repaint() {
    planDirty = true
    requestDraw()
  }
  function resize() {
    if (!canvas.isConnected) return
    const target = inside ? walkHost : host
    const w = Math.max(1, target.clientWidth)
    const h = Math.max(1, target.clientHeight)
    const ratio = Math.min(
      Math.max(1.35, window.devicePixelRatio || 1),
      Math.sqrt(3200000 / (w * h)),
      2,
    )
    if (w !== width || h !== height || renderer.getPixelRatio() !== ratio) {
      width = w
      height = h
      renderer.setDrawingBufferSize(width, height, ratio)
      eye.aspect = width / height
      eye.fov = width > height ? THREE.MathUtils.clamp(91 / eye.aspect, 48, 63) : 76
      eye.updateProjectionMatrix()
    }
    repaint()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  observer.observe(walkHost)
  function turnPlan(dx) {
    flight = null
    labels.classList.remove('moving')
    used = true
    angle -= dx
    repaint()
  }
  rotateByDrag(canvas, turnPlan, { enabled: () => !inside })
  canvas.addEventListener('keydown', (e) => {
    if (inside || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    e.preventDefault()
    turnPlan(e.key === 'ArrowLeft' ? -0.18 : 0.18)
  })

  const controls = walkControls({
    modal,
    canvas,
    destination,
    stick: $('#walk-stick'),
    active: () => inside && modal.open,
    look(dx, dy) {
      clearStill()
      yaw += dx
      pitch = THREE.MathUtils.clamp(pitch - dy, -1.25, 1.25)
      repaint()
    },
    repaint,
  })

  overview.onclick = reset
  function halt() {
    controls.reset()
    previous = undefined
    speed = 0
  }

  function clearStill() {
    still?.remove()
    still = null
  }

  function capture(render) {
    const snapshot = document.createElement('canvas')
    snapshot.width = canvas.width
    snapshot.height = canvas.height
    const ctx = snapshot.getContext('2d')
    if (!ctx) return
    render()
    ctx.drawImage(canvas, 0, 0)
    snapshot.style.pointerEvents = 'none'
    snapshot.setAttribute('aria-hidden', 'true')
    return snapshot
  }

  // Blend between distant viewpoints without flying through solid walls.
  function dissolve() {
    if (!inside || !walkReady || reduced.matches) return
    clearStill()
    const snapshot = capture(optics.draw)
    if (!snapshot) return
    still = snapshot
    walkHost.append(snapshot)
    snapshot
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-out' })
      .finished.then(() => {
        if (still === snapshot) clearStill()
      })
  }
  async function prepareWalk() {
    const [view] = await Promise.all([
      makeView(renderer, environment.night).catch((error) => console.warn('Вид из окон', error)),
      environment.prepareLights(),
      optics.prepare(),
    ])
    sky = view
    if (sky) {
      sky.visible = inside
      scene.add(sky)
    }
    walkReady = true
    if (inside) repaint()
  }
  function walk(id, chair = null) {
    dissolve()
    if (!inside) {
      // The plan and the tour share a single WebGL canvas. Keep the last
      // view behind the dialog as it fades in, with its pins still in place.
      if (!reduced.matches && root.classList.contains('ready')) {
        const bounds = host.getBoundingClientRect()
        if (bounds.bottom > 0 && bounds.top < innerHeight) {
          const planFrame = capture(() => renderer.render(scene, plan))
          if (planFrame) host.append(planFrame)
        }
      }
      inside = true
      walkHost.append(canvas)
      environment.inside(true, night)
    }
    halt()
    destination.value = id
    seat = chair
    ;[x, z, yaw, pitch] = chair ? [chair.x, chair.z, chair.yaw, -0.16] : stops[id]
    if (!chair && walkHost.clientWidth < walkHost.clientHeight) {
      pitch -= 0.085
      if (id === 'lobby') yaw = 0.16
      if (id === '4') yaw = 2.92
    }
    $('#stand').hidden = !seat
    if (sky) sky.visible = true
    updateTrip()
    if (!walkReady) {
      showWalkCover(id)
      preparing ??= prepareWalk().catch((error) => {
        console.warn('Подготовка 3D-тура', error)
        host.dispatchEvent(new Event('rendererror'))
      })
    } else $('#walk-state').textContent = ''
    trip.disabled = false
    resize()
    canvas.setAttribute('aria-label', 'Вид от первого лица')
    canvas.setAttribute('aria-describedby', 'walk-help')
    canvas.focus({ preventScroll: true })
  }
  function describePlan() {
    canvas.setAttribute('aria-label', 'Повернуть план стрелками влево и вправо')
    canvas.removeAttribute('aria-describedby')
  }
  function stop() {
    if (!inside) return
    halt()
    inside = false
    optics.release()
    if (sky) sky.visible = false
    environment.inside(false, night)
    environment.door(0, 0)
    describePlan()
    clearStill()
    host.replaceChildren(canvas)
    resize()
  }
  destination.onchange = () => walk(destination.value)
  $('#stand').onclick = () => {
    stand()
    repaint()
    canvas.focus()
  }
  trip.onclick = () => {
    const zone = currentZone()
    const code = seat?.code
    modal.close()
    stop()
    selectZone(spaces[zone - 1])
    book(zone, code)
  }
  canvas.tabIndex = 0
  describePlan()
  resize()
  return {
    bookingPlan,
    setNight(value) {
      if (value === night) return
      if (!night && value) {
        environment.prepareLights().then(() => {
          bookingPlan?.invalidate()
          repaint()
        })
      }
      night = value
      environment.setNight(value, inside)
      bookingPlan?.invalidate()
      repaint()
    },
    inspect(id, code) {
      selectZone(spaces.find((space) => space.id === id))
      const chair = id !== 3 && chairs().find((item) => item.code === code)
      modal.showModal()
      walk(String(id), chair || null)
    },
    walk,
    stop,
    returnToPlan() {
      if (!inside) return
      const zone = currentZone()
      stop()
      selectZone(spaces[zone - 1], true)
    },
    focus(id, approach) {
      if (!inside && (approach || (zoom >= 0.9 && selected !== id))) focusZone(id)
      selected = id
      repaint()
    },
  }
}
