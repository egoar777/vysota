import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Matrix4, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer'

// Test the packed asset delivered to the browser, including the Blender → glTF
// axis change, node transforms and EXT_mesh_gpu_instancing.
const data = await readFile(new URL('./public/models/Objects.glb', import.meta.url))
const { scene } = await new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')
scene.updateMatrixWorld()

function pieces(name) {
  const result = []
  scene.traverse((mesh) => {
    if (mesh.material?.name !== name) return
    const geometry = mesh.geometry
    for (let i = 0; i < (mesh.count ?? 1); i++) {
      const matrix = new Matrix4()
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i, matrix)
      matrix.premultiply(mesh.matrixWorld)
      const center = geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(matrix)
      const normal = new Vector3()
        .fromBufferAttribute(geometry.attributes.normal, 0)
        .transformDirection(matrix)
      result.push({ center, normal })
    }
  })
  return result
}
const screens = pieces('Retina')
const desks = [-5.46, 0, 5.46].flatMap((x) => [4.7, -1.35].map((z) => [x, z]))

test('Экраны ноутбуков обращены к креслам, iMac — к сотруднику за стойкой', () => {
  const chairs = desks.flatMap(([x, z]) => [
    [x - 1.4, z + 1.1],
    [x + 1.4, z - 1.1],
  ])
  chairs.push([-12.7, 1.4], [11.18, 6.46], [-1.93, 10.93], [-10.52, 6.03])
  assert.equal(screens.length, chairs.length)
  for (const [x, z] of chairs) {
    const panel = screens.find(({ center }) => Math.abs(center.x - x) < 0.01 && Math.abs(center.z - z) < 1.07)
    assert.ok(panel, 'Нет экрана перед креслом ' + [x, z])
    assert.ok((z - panel.center.z) * panel.normal.z > 0.55, 'Экран развёрнут от кресла ' + [x, z])
    if (x === -10.52)
      assert.ok(Math.abs(panel.normal.y) < 0.001) // Vertical after mesh quantization
    else assert.ok(panel.normal.y > 0.18)
    if (x === -10.52) assert.ok(panel.center.y > 1.25)
  }
})

test('Чашки и блюдца не пересекаются с блоками розеток', () => {
  const outlets = []
  for (const [x, z, count] of [...desks.map(([x, z]) => [x, z, 3]), [-12, 2.5, 2]])
    for (let i = 0; i < count; i++)
      for (const side of [-1, 1])
        outlets.push([x + (i - (count - 1) / 2) * 1.4 + side * 0.43, z - side * 0.13])
  for (const offset of [-0.63, -0.21, 0.21, 0.63]) outlets.push([12 + offset, 7.5])
  const cups = pieces('Coffee')
  assert.equal(cups.filter(({ center }) => center.z > -6.4).length, 17)
  assert.equal(cups.filter(({ center }) => center.z < -6.4).length, 6)
  for (const { center } of cups)
    for (const [x, z] of outlets) {
      const gap = Math.hypot(
        Math.max(0, Math.abs(center.x - x) - 0.136),
        Math.max(0, Math.abs(center.z - z) - 0.053),
      )
      assert.ok(gap > 0.07, 'Блюдце закрывает розетку ' + [x, z])
    }
})
