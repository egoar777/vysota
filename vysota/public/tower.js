import * as THREE from 'three'
import { readModel, viewport, sunlight, kit, rotateByDrag, scrollCamera, observeView } from './scene-kit.js'
import { waitForScroll } from './motion.js'

// Elevations in the source tower. Floor24 is exported in local coordinates.
const base = 80.8,
  height = 3.8,
  middle = base + height / 2
const $ = (selector) => document.querySelector(selector)

function landscaping(scene) {
  const { box, round, finish } = kit(scene)
  for (const side of [-1, 1]) {
    for (const z of [-14, -3, 8, 17]) {
      const x = side * 20.8
      round(0x858480, x, 0.31, z, 1.9, 0.61, 1.9)
      round(0x473526, x, 1.74, z, 0.24, 2.52, 0.24)
      for (let j = 0; j < 8; j++) {
        const a = j * 2.4
        round(
          j % 2 ? 0x587055 : 0x758264,
          x + Math.sin(a) * 0.64,
          2.88 + j * 0.22,
          z + Math.cos(a) * 0.64,
          1.58,
          1.32,
          1.65,
          a,
          0.35,
        )
      }
    }
    for (let j = 0; j < 7; j++) {
      box(0x555d5c, side * (3.25 + j * 1.6), 0.42, 20, 0.17, 0.9, 0.17)
      box(0xffedb5, side * (3.25 + j * 1.6), 0.84, 20, 0.18, 0.18, 0.18)
    }
  }
  finish()
}

export async function mountTower(reduced, bindLighting) {
  const host = $('#facade'),
    status = $('#tower-state')
  const renderer = viewport(host),
    canvas = renderer.domElement
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 550)
  const building = await readModel('Royal33', status)
  await waitForScroll()
  if (!canvas.isConnected) return
  const band = new Set(),
    windows = new Set(),
    reflection = { value: 1 }
  building.traverse((obj) => {
    if (!obj.isMesh) return
    const m = obj.material
    m.side = THREE.FrontSide
    if (/^Vision/.test(m.name) || m.name === 'Glass') {
      const isFloor = m.name === 'Glass'
      m.transparent = false
      m.depthWrite = true
      m.opacity = 1
      m.metalness = 0.15
      m.roughness = 0.32
      const glazing = isFloor ? band : windows
      glazing.add(m)
      // Broad sky reflections vary continuously along the curved facade.
      m.onBeforeCompile = (shader) => {
        shader.uniforms.facadeReflection = reflection
        shader.fragmentShader = 'uniform float facadeReflection;\n' + shader.fragmentShader
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          vec3 N = inverseTransformDirection(normal,viewMatrix);
          vec3 V = inverseTransformDirection(normalize(vViewPosition),viewMatrix);
          vec3 R = reflect(-V,N);
          float glint = pow(max(dot(R, normalize(vec3(-.72,.23,.65))),0.),14.);
          float edge = smoothstep(.5,.98,abs(R.x));
          outgoingLight += facadeReflection * (vec3(.45,.63,.74)*edge*.32 + vec3(1.,.79,.49)*glint*.77);
          #include <opaque_fragment>`,
        )
      }
    } else {
      m.metalness = Math.min(m.metalness, 0.34)
    }
  })
  const ambient = new THREE.HemisphereLight(0xfff9f0, 0x93afc0, 1.42)
  const key = sunlight(scene, 0xffdbac, 2.12, -80, 80, 40)
  const fill = sunlight(scene, 0xc0e1ff, 1.52, 40, 50, -40)
  const facadeLights = new THREE.Group()
  scene.add(building, ambient, facadeLights)
  landscaping(scene)
  await renderer.compileAsync(scene, camera)
  if (!canvas.isConnected) return
  const button = $('#floor-button'),
    pop = $('.storey')
  let angle = 0.46,
    scale = 1,
    width,
    viewHeight,
    labelWidth,
    frame,
    visible = false,
    dirty = true,
    interacted = false
  const point = new THREE.Vector3()
  function draw() {
    frame = null
    if (!visible || !canvas.isConnected || !width || !viewHeight) return
    dirty = false
    const aspect = width / viewHeight
    const span = Math.max(146, 65 / aspect) / scale
    camera.left = (-span * aspect) / 2
    camera.right = -camera.left
    camera.top = span / 2
    camera.bottom = -camera.top
    camera.position.set(200 * Math.sin(angle), 90, 200 * Math.cos(angle))
    camera.lookAt(0, 65, 0)
    camera.updateProjectionMatrix()
    const start = performance.now()
    renderFacade()
    point.set(0, middle, 0).project(camera)
    const x = Math.min(width - labelWidth - 5, width / 2 + Math.max(24, (viewHeight * 19) / span))
    const y = ((1 - point.y) * viewHeight) / 2
    pop.style.transform = `translate3d(${x}px, ${y}px, 0)`
    if (!status.hidden) {
      status.hidden = true
      host.parentElement.classList.add('ready')
      scrollCamera(host, '#tower', 'top top', start, followScroll)
    }
  }
  function followScroll(progress) {
    const next = 0.46 + (1 - progress) * 1.07
    if (interacted || next === angle) return
    angle = next
    scale = 0.86 + 0.14 * progress
    repaint()
  }
  const repaint = () => {
    dirty = true
    if (visible && !frame) frame = requestAnimationFrame(draw)
  }
  function resize() {
    if (!canvas.isConnected) return
    labelWidth = pop.offsetWidth
    if (width !== host.clientWidth || viewHeight !== host.clientHeight) {
      width = host.clientWidth
      viewHeight = host.clientHeight
      renderer.setSize(width, viewHeight, false)
    }
    repaint()
  }
  function highlight(on) {
    if (pop.classList.contains('lit') === on) return
    pop.classList.toggle('lit', on)
    repaint()
  }

  let night = 0, daylight, loadingLights
  const lamps = new Set()
  async function loadLights() {
    try {
      const mesh = await readModel('tower-lights')
      if (!canvas.isConnected) return
      mesh.traverse((obj) => {
        if (!obj.isMesh) return
        const lamp = obj.material
        lamp.transparent = true
        lamp.depthWrite = false
        lamp.forceSinglePass = true
        lamps.add(lamp)
      })
      facadeLights.add(mesh)
      // Let the windows fade in if their mesh arrives late on a slow connection.
      if (window.gsap && !reduced.matches && night > 0.2) {
        gsap.from([...lamps], { opacity: 0, duration: 0.55, ease: 'sine.inOut', onUpdate: repaint })
      }
      repaint()
    } catch (error) {
      loadingLights = null
      console.warn('Подсветка башни', error)
    }
  }
  function renderLighting(dark) {
    ambient.intensity = dark ? 0.32 : 1.42
    ambient.color.set(dark ? 0x98b8ff : 0xfff9f0)
    key.intensity = dark ? 0.42 : 2.12
    key.color.set(dark ? 0x849fff : 0xffdbac)
    fill.intensity = dark ? 0.24 : 1.52
    reflection.value = dark ? 0.055 : 1
    for (const m of windows) {
      m.color.set(dark ? 0x25445f : 0x487899)
      m.emissive.set(dark ? 0x07121d : 0x081b27)
    }
    const on = pop.classList.contains('lit')
    for (const m of band) {
      m.emissive.set(on ? 0xbbf34d : dark ? 0x687d2d : 0x526d27)
      m.color.set(on ? 0xd8ff87 : dark ? 0x74884a : 0x97ba90)
    }
    facadeLights.visible = dark
    renderer.render(scene, camera)
  }
  // Draw both exposures at the same camera pose. Only a change of view, size
  // or highlight needs new renders during the fade. CSS blends the frames.
  function renderFacade() {
    if (night > 0 && night < 1) {
      if (!daylight) {
        daylight = document.createElement('canvas').getContext('2d')
        if (!daylight) return renderLighting(night >= 0.5)
        daylight.canvas.setAttribute('aria-hidden', 'true')
        host.append(daylight.canvas)
        host.classList.add('blending')
      }
      if (daylight.canvas.width !== canvas.width) daylight.canvas.width = canvas.width
      if (daylight.canvas.height !== canvas.height) daylight.canvas.height = canvas.height
      renderLighting(false)
      daylight.globalCompositeOperation = 'copy'
      daylight.drawImage(canvas, 0, 0)
    } else {
      clearDaylight()
    }
    renderLighting(night > 0)
  }
  function clearDaylight() {
    daylight?.canvas.remove()
    daylight = null
    host.classList.remove('blending')
  }
  function updateLighting(value) {
    if (night === 0 && value > 0 && !loadingLights) loadingLights = loadLights()
    night = value
    if (!daylight || night === 0 || night === 1) repaint()
  }
  // Raycast the actual glass and cladding, then measure the hit in world metres.
  const ray = new THREE.Raycaster(),
    cursor = new THREE.Vector2()
  function hitsFloor(e) {
    const rect = canvas.getBoundingClientRect()
    cursor.set((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height)
    if (Math.abs(cursor.x) > 0.84 || Math.abs(cursor.y - point.y) > 0.13) return false
    ray.setFromCamera(cursor, camera)
    const hit = ray.intersectObject(building, true)[0]
    return !!hit && hit.point.y >= base - 0.62 && hit.point.y <= base + height + 0.62
  }
  canvas.onpointermove = (e) => {
    if (e.buttons || e.pointerType === 'touch') return
    const hit = hitsFloor(e)
    canvas.style.cursor = hit ? 'pointer' : ''
    highlight(hit)
  }
  canvas.onpointerleave = () => highlight(false)
  button.onpointerenter = button.onfocus = () => highlight(true)
  button.onpointerleave = button.onblur = () => highlight(false)
  function turn(dx) {
    interacted = true
    highlight(false)
    angle -= dx
    repaint()
  }
  rotateByDrag(canvas, turn, {
    click(e) {
      if (hitsFloor(e)) button.click()
    },
  })
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', 'Повернуть башню стрелками влево и вправо')
  canvas.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    turn(e.key === 'ArrowLeft' ? -0.18 : 0.18)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  observer.observe(pop)
  const visibility = observeView(host, (inView) => {
    visible = inView
    if (visible && dirty) repaint()
  })
  host.addEventListener('rendererror', () => {
    observer.disconnect()
    visibility.disconnect()
    clearDaylight()
    window.gsap?.killTweensOf([...lamps])
    pop.style.transform = ''
  }, { once: true })
  bindLighting(updateLighting)
  resize()
}
