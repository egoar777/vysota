import * as THREE from 'three'
import { GLTFLoader } from '/lib/loaders/GLTFLoader.js'
import { MeshoptDecoder } from '/lib/decoder.js'
import { waitForScroll } from './motion.js'

// Unpack the large floors and facades off the main thread while the user scrolls.
if (window.Worker && MeshoptDecoder.supported) {
  try {
    MeshoptDecoder.useWorkers(2)
  } catch {
    // The decoder also works inline when blob workers are unavailable.
  }
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
export async function readModel(id, status) {
  const { scene } = await loader.loadAsync('/models/' + id + '.glb', (event) => {
    if (!status || !event.total) return
    const text = 'Загрузка · ' + Math.round((event.loaded * 100) / event.total) + ' %'
    if (status.textContent !== text) status.textContent = text
  })
  return scene
}

export async function readTexture(url, flipY = true) {
  // Decode from the response blob off-thread, including the vertical flip.
  if (window.createImageBitmap) {
    try {
      const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: flipY ? 'flipY' : 'none' })
      const map = new THREE.Texture(await loader.loadAsync(url))
      map.needsUpdate = true
      return map
    } catch {
      // Some browsers can display WebP but cannot decode it as an ImageBitmap.
    }
  }
  const map = await new THREE.TextureLoader().loadAsync(url)
  map.flipY = flipY
  await map.image.decode?.().catch(() => {})
  return map
}

// Spread uploads across frames instead of sending every map on the first draw.
export async function uploadTextures(renderer, textures) {
  const maps = new Set(textures.filter(Boolean))
  await waitForScroll()
  let start = performance.now()
  for (const map of maps) {
    if (!renderer.domElement.isConnected) return
    renderer.initTexture(map)
    if (performance.now() - start > 5) {
      await new Promise(requestAnimationFrame)
      start = performance.now()
    }
  }
}

export function viewport(host) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65))
  const canvas = renderer.domElement
  // Some devices create a context successfully but reject a program on the
  // first draw. Switch to the same static view as a device without WebGL.
  let failed = false
  function fallback() {
    if (failed) return
    failed = true
    queueMicrotask(() => {
      host.dispatchEvent(new Event('rendererror'))
      canvas.remove()
      renderer.dispose()
    })
  }
  renderer.debug.onShaderError = fallback
  canvas.addEventListener('webglcontextlost', fallback, { once: true })
  host.append(canvas)
  return renderer
}

export function sunlight(scene, color, intensity, x, y, z) {
  const sun = new THREE.DirectionalLight(color, intensity)
  sun.position.set(x, y, z)
  scene.add(sun)
  return sun
}

// Scrolling can resume while the model downloads. Defer the expensive first
// frame until the view settles, but keep subsequent camera motion responsive.
export function observeView(element, change, rootMargin = '0px') {
  let first = true, visible
  const observer = new IntersectionObserver(async (entries) => {
    visible = entries.at(-1).isIntersecting
    if (first && visible) {
      await waitForScroll()
      if (!visible || !first) return
      first = false
    }
    change(visible)
  }, { rootMargin })
  observer.observe(element)
  return observer
}

// A costly first draw (e.g. software WebGL) can block scrolling for seconds.
// In that case move the composited view, including its labels, instead of
// rendering the entire scene on each scroll tick. Drag still uses the camera.
export async function scrollCamera(host, trigger, end, start, render, layers = host.parentElement) {
  if (!window.gsap || !window.ScrollTrigger) return
  // WebGL submits commands asynchronously. Include the wait for presentation.
  await new Promise(requestAnimationFrame)
  const slow = performance.now() - start > 100
  if (!host.isConnected || !host.querySelector('canvas')) return
  const motion = gsap.matchMedia()
  motion.add('(prefers-reduced-motion: no-preference)', () => {
    const scrollTrigger = { trigger, start: 'top bottom', end, scrub: 0.24 }
    if (slow) {
      gsap.from(layers, { scale: 0.9, ease: 'none', scrollTrigger })
      return
    }
    const view = { progress: 0 }
    gsap.to(view, {
      progress: 1,
      ease: 'none',
      scrollTrigger,
      onUpdate: () => render(view.progress),
    })
    render(view.progress)
    return () => render(1)
  })
  host.addEventListener('rendererror', () => motion.revert(), { once: true })
}

// Batch repeated accessories without altering the exported furniture or textures.
export function kit(group) {
  const box = new THREE.BoxGeometry(),
    cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 18)
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.58 })
  const matrix = new THREE.Object3D()
  const shapes = new Map()
  function part(geometry, color, x, y, z, w, h, d, yaw = 0, tilt = 0) {
    matrix.position.set(x, y, z)
    matrix.scale.set(w, h, d)
    matrix.rotation.set(tilt, yaw, 0, 'YXZ')
    matrix.updateMatrix()
    if (!shapes.has(geometry)) shapes.set(geometry, [])
    shapes.get(geometry).push([matrix.matrix.clone(), new THREE.Color(color)])
  }
  return {
    box: (...args) => part(box, ...args),
    round: (...args) => part(cyl, ...args),
    finish() {
      for (const [geometry, parts] of shapes) {
        const mesh = new THREE.InstancedMesh(geometry, mat, parts.length)
        parts.forEach(([matrix, color], index) => {
          mesh.setMatrixAt(index, matrix)
          mesh.setColorAt(index, color)
        })
        mesh.castShadow = mesh.receiveShadow = true
        group.add(mesh)
      }
    },
  }
}

export function rotateByDrag(canvas, turn, { click, enabled = () => true } = {}) {
  let drag
  canvas.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0 || !enabled()) return
    drag = { x: e.clientX, y: e.clientY, prev: e.clientX, id: e.pointerId, turning: false }
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return
    if (Math.abs(e.clientX - drag.x) > 4) drag.turning = true
    if (drag.turning) turn(((e.clientX - drag.prev) * 4) / canvas.clientWidth)
    drag.prev = e.clientX
  })
  canvas.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return
    const tapped = !drag.turning && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 4
    drag = null
    if (tapped) click?.(e)
  })
  canvas.addEventListener('lostpointercapture', (e) => {
    if (drag?.id === e.pointerId) drag = null
  })
}
