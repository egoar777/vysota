import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const source = 'scripts/assets/'
const output = 'public/models/'
const temp = mkdtempSync(join(tmpdir(), 'vysota-'))
// The exterior file includes a second copy of the complete interior. Retain the
// floor slab and the mullions and load the room contents only once, in Floor24.
function shell() {
  const file = readFileSync(source + 'Royal33.glb')
  const size = file.readUInt32LE(12)
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + size))
  const scene = gltf.scenes[gltf.scene || 0]
  scene.nodes = scene.nodes.filter((i) => {
    const node = gltf.nodes[i]
    return (
      Math.abs((node.translation?.[1] || 0) - 80.96) > 0.001 || node.name.includes('Витражи и перекрытие')
    )
  })
  gltf.nodes.forEach((node, i) => {
    if (!scene.nodes.includes(i)) gltf.nodes[i] = {}
  })
  const json = Buffer.from(JSON.stringify(gltf))
  if (json.length > size) throw Error('Unexpected GLB layout')
  file.fill(32, 20, 20 + size)
  json.copy(file, 20)
  const path = join(temp, 'shell.glb')
  writeFileSync(path, file)
  return path
}
try {
  for (const id of ['Royal33', 'Floor24']) {
    const input = id === 'Royal33' ? shell() : join(temp, 'floor.glb')
    if (id === 'Floor24') {
      const mac = '/Applications/Blender.app/Contents/MacOS/Blender'
      const blender = process.env.BLENDER || (existsSync(mac) ? mac : 'blender')
      execFileSync(blender, ['-b', '--python-exit-code', '1', '-P', 'scripts/render.py'], {
        stdio: 'inherit',
        env: { ...process.env, SHOTS: 'objects', BUILD_FLOOR: input },
      })
    }
    execFileSync(
      'gltfpack',
      [
        '-i',
        input,
        '-o',
        output + id + '.glb',
        '-cc',
        '-ce',
        'ext',
        '-vp',
        '16',
        '-vtf',
        ...(id === 'Floor24' ? ['-km', '-kn', '-ke', '-kv'] : []),
      ],
      { stdio: 'inherit' },
    )
  }
} finally {
  rmSync(temp, { recursive: true })
}
