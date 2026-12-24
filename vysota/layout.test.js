import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aisle, chairs, free, nearestZone, stops, tableGroups } from './public/layout.js'

const asset = (name) => readFileSync(new URL('./public/models/' + name, import.meta.url))
const grid = asset('walk.bin')
const model = asset('Floor24.glb')
const gltf = JSON.parse(model.toString('utf8', 20, 20 + model.readUInt32LE(12)))
const doors = gltf.nodes.filter((node) => node.extras?.slidingDoor)

test('Все остановки и выходы из кресел находятся в доступной от лифта части этажа', () => {
  assert.equal(grid.length, 51200)
  for (const [id, [x, z]] of Object.entries(stops)) {
    assert.ok(free(grid, x, z), id)
    assert.equal(nearestZone(x, z), Number(id) || null, id)
  }
  assert.equal(chairs().length, 49)
  for (const seat of chairs()) {
    const [x, z] = aisle(seat)
    assert.ok(free(grid, x, z), seat.code)
    assert.equal(nearestZone(x, z), seat.zone, seat.code)
    assert.ok(!free(grid, seat.x, seat.z), seat.code)
  }
})

test('Через каждый проём можно пройти, сквозь соседнее остекление и стены кабинета нельзя', () => {
  assert.equal(doors.length, 8)
  for (const { name, extras } of doors) {
    const [x, z, dx, dz] = extras.slidingDoor
    const width = Math.hypot(dx, dz)
    for (let i = -10; i <= 10; i++) {
      const t = i / 20 / width
      assert.ok(free(grid, x + t * dz, z - t * dx), name)
    }
    assert.ok(!free(grid, x + dx, z + dz), name)
  }
  for (const x of [-4.15, -0.82]) {
    for (let z = 8.4; z < 12.7; z += 0.05) assert.ok(!free(grid, x, z))
  }
  assert.equal(nearestZone(-5, 9.5), null)
  assert.equal(nearestZone(1.5, 9.5), null)
})

test('Двери кабин оставляют место для рамы у поперечной стены', () => {
  const bay = (5.6 + 5) / 3
  for (let i = 1; i <= 3; i++) {
    const name = `Звонки ${i} • дверь`
    const door = doors.find((node) => node.name === name)
    assert.ok(door, name)
    const [, z, , dz] = door.extras.slidingDoor
    const wallFace = -5 + i * bay - 0.07
    const closedEdge = -z + dz / 2
    assert.ok(wallFace - closedEdge >= 0.055, name)
  }
})

test('Коды мест за столами совпадают с планом и общей бронью переговорной', () => {
  const hall = tableGroups(1)
  assert.equal(hall.length, 6)
  assert.equal(new Set(hall.flat()).size, 36)
  assert.deepEqual(hall[3], ['A-02', 'A-04', 'A-06', 'A-01', 'A-03', 'A-05'])
  assert.deepEqual(tableGroups(2), [['B-02', 'B-04', 'B-01', 'B-03']])
  const codes = chairs().map((seat) => seat.code)
  assert.equal(codes.filter((c) => c === 'P-01').length, 1)
  assert.equal(codes.filter((c) => c === 'M-01').length, 8)
})

test('После сжатия модели материалы сохраняют UV для фототекстур и прожилок листьев', () => {
  const objects = asset('Objects.glb')
  const props = JSON.parse(objects.toString('utf8', 20, 20 + objects.readUInt32LE(12)))
  const expected = new Set([
    'Oak',
    'Walnut',
    'Lagoon',
    'Clay',
    'Sage',
    'Acoustic',
    'Oatmeal',
    'Felt',
    'Chalk',
    'Charcoal',
    'Leather',
    'Linen',
    'Soil',
    'Leaf',
  ])
  const found = new Set()
  for (const { meshes, materials, accessors } of [gltf, props]) {
    for (const { attributes, material } of meshes.flatMap((mesh) => mesh.primitives)) {
      const { name } = materials[material]
      if (!expected.has(name)) continue
      const uv = accessors[attributes.TEXCOORD_0]
      assert.equal(uv?.type, 'VEC2', name)
      assert.equal(uv.count, accessors[attributes.POSITION].count, name)
      found.add(name)
    }
  }
  assert.deepEqual(found, expected)
})
