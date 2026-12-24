const PI = Math.PI
export const markers = [
  [0, 1.15, 0.85],
  [-12, 1.21, 2.5],
  [12, 1.19, 7.5],
  [-2.35, 1.22, 10.75],
]
// x, z, direction, tilt. All standing positions must be inside the walkable area.
export const stops = {
  lobby: [-10.84, 9.34, 0.42, -0.065],
  1: [7.89, 2.1, -2.29, -0.095],
  2: [-9.48, 1.02, -2.16, -0.078],
  3: [9.45, 9.32, 0.96, -0.083],
  4: [-2.76, 9.29, 2.66, -0.09],
  lockers: [-9, -2.04, -1.72, -0.15],
  calls: [9.14, 4.12, 0.68, 0.04],
  kitchen: [-6.98, -7.6, -0.64, -0.13],
  club: [7.73, -8.13, -0.84, -0.15],
  garden: [1.01, 7.25, 2.12, -0.13],
}

export function chairs() {
  const result = []
  function table(x, z, n, zone, prefix, start) {
    for (let i = 0; i < n; i++)
      for (const s of [1, -1]) {
        const code = prefix + '-' + String(start + i * 2 + (s === 1 ? 0 : 1)).padStart(2, '0')
        result.push({
          x: x + 1.4 * (i - (n - 1) / 2),
          z: z + 1.1 * s,
          yaw: s === 1 ? 0 : PI,
          zone,
          code,
          tableZ: z,
          tableX: x,
        })
      }
  }
  for (const x of [-5.46, 0, 5.46]) for (const z of [4.7, -1.35]) table(x, z, 3, 1, 'A', result.length + 1)
  table(-12, 2.5, 2, 2, 'B', 1)
  result.push({ x: -1.93, z: 10.93, yaw: PI, zone: 4, code: 'P-01' })
  for (const s of [-1, 1]) {
    result.push({ x: 12 + 1.75 * s, z: 7.5, yaw: (-s * PI) / 2, zone: 3, code: 'M-01' })
    for (const x of [11.18, 12, 12.82])
      result.push({ x, z: 7.5 + s * 1.04, yaw: s === 1 ? 0 : PI, zone: 3, code: 'M-01' })
  }
  return result
}

// Read the plan from back to front and left to right, including the two
// opposing rows at each table. Seat codes stay tied to their database IDs.
export function tableGroups(zone) {
  const groups = new Map()
  for (const seat of chairs().filter((s) => s.zone === zone && s.tableZ !== undefined)) {
    const key = [seat.tableX, seat.tableZ].join(',')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(seat)
  }
  return [...groups.values()]
    .sort(([a], [b]) => a.tableZ - b.tableZ || a.tableX - b.tableX)
    .map((group) => group.sort((a, b) => a.z - b.z || a.x - b.x).map((s) => s.code))
}

export function aisle(seat) {
  // The head chair by the east mullion has a narrower aisle.
  const step = seat.zone === 3 && seat.x > 13 ? 0.75 : 0.8
  return [seat.x - step * Math.sin(seat.yaw), seat.z + step * Math.cos(seat.yaw)]
}

export function free(grid, u, v) {
  const col = Math.round(u * 20) + 320,
    row = Math.round(v * 20) + 320
  if (col < 0 || col >= 640 || row < 0 || row >= 640) return false
  const bit = row * 640 + col
  return !!(grid[bit >> 3] & (128 >> (bit & 7)))
}

export function nearestZone(x, z) {
  if (x < -9 && z > 0 && z < 5) return 2
  if (x > 9 && z > 5) return 3
  if (z > 8.35 && x > -4.15 && x < -0.82) return 4
  if (Math.abs(x) < 9 && z >= -6.4 && z < 6.85) return 1
  return null
}
