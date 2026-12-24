import * as THREE from 'three'
import { readTexture } from './scene-kit.js'

// One sampler set per scan. UVs in Floor24 cover 0.84 tiles per metre.
// The mean swatch lets the same woven cloth take different dye colours.
const scans = {
  oak: { mean: 0xe1cbb3, repeat: [0.61, 1.21], roughness: true },
  walnut: { mean: 0x726e69, repeat: [2.4, 3.8], roughness: true },
  linen: { mean: 0x91abcd, repeat: [1.97, 1.97] },
  weave: { mean: 0xaf906a, repeat: [1.87, 1.87] },
  pile: { mean: 0xe8d2bb, repeat: [1.55, 1.55] },
  lime: { mean: 0x8d877a, repeat: [0.81, 0.81], roughness: true },
  leather: { mean: 0x502d0f, repeat: [2, 2] },
}

// Albedo under neutral light, roughness (multiplier for mapped surfaces),
// tangent-space relief and contrast relative to the measured swatch.
const palette = {
  Oak: ['oak', 0xa97241, 0.64, 1.77, 3.71],
  Walnut: ['walnut', 0x543726, 0.54, 1.55, 1.85],
  Lagoon: ['weave', 0x4b6759, 0.79, 0.71, 1.72],
  Clay: ['weave', 0x994516, 0.81, 0.76, 1.85],
  Sage: ['weave', 0x809076, 0.9, 0.52, 1.1],
  Acoustic: ['weave', 0x205651, 0.86, 0.68, 1.28],
  Oatmeal: ['weave', 0xc4ae87, 0.89, 0.58, 1.05],
  Felt: ['pile', 0x615c59, 0.96, 1.04, 1.12],
  Chalk: ['lime', 0xd8c4ac, 0.82, 0.62, 0.46],
  Charcoal: ['leather', 0x583322, 0.48, 0.36, 0.72],
  Leather: ['leather', 0x44332b, 0.51, 0.31, 0.63],
  Linen: ['linen', 0x45513b, 0.75, 0.58, 1],
  Soil: ['pile', 0x36351b, 0.96, 1.7, 2.3],
}

export async function surfaceLibrary(renderer) {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  async function load(name, suffix) {
    try {
      const t = await readTexture('/models/surfaces/' + name + suffix + '.webp')
      if (!suffix) t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(...scans[name].repeat)
      t.anisotropy = anisotropy
      return t
    } catch (error) {
      console.warn('Текстура ' + name + suffix, error)
      return null
    }
  }
  const sets = new Map()
  await Promise.all(
    Object.keys(scans).map(async (name) => {
      const maps = await Promise.all([
        load(name, ''),
        load(name, '-n'),
        scans[name].roughness ? load(name, '-r') : null,
      ])
      sets.set(name, maps)
    }),
  )

  return (material) => {
    const finish = palette[material.name]
    if (!finish) return
    const [scan, tint, roughness, relief, contrast] = finish
    const [map, normal, rough] = sets.get(scan)
    material.color.set(tint)
    material.roughness = roughness
    material.metalness = 0
    material.map = map
    material.normalMap = normal
    material.normalScale.setScalar(relief)
    material.roughnessMap = rough
    if (map) {
      const mean = new THREE.Color(scans[scan].mean)
      material.color.multiply(new THREE.Color(1 / mean.r, 1 / mean.g, 1 / mean.b))
      material.userData.scan = { mean, contrast }
    }
  }
}

export function grain(shader, material) {
  const scan = material.userData.scan
  if (!scan) return
  shader.uniforms.swatch = { value: scan.mean }
  shader.uniforms.contrast = { value: scan.contrast }
  shader.fragmentShader =
    'uniform vec3 swatch; uniform float contrast;\n' +
    shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec3 texel = texture2D(map, vMapUv, -.52).rgb;
      #ifdef FABRIC
        // At a distance the thread pattern falls below one pixel. Add a
        // second, coarser scale to preserve variation between yarn bundles.
        vec3 yarn = texture2D(map, vMapUv*.396, -.32).rgb;
        texel *= clamp(.61 + .39*yarn/swatch, .6, 1.38);
      #endif
      #ifdef VARNISH
        // Layer fine longitudinal pores over the growth rings.
        vec3 pores = texture2D(map, vMapUv*vec2(.73,4.2),-.45).rgb;
        texel += .55*(pores-swatch);
      #endif
      diffuseColor.rgb *= max(mix(swatch, texel, contrast), .08 * swatch);
    `,
    )
}

// Use the leaf's own UVs so veins follow the curved blade along its length.
export const leafPattern = `
  vec2 blade = vec2(abs(vUv.x - .5) * 2., 1. - vUv.y);
  float rib = 1. - smoothstep(.013, .035 + fwidth(blade.x), blade.x);
  float vein = (blade.y - .043*blade.x - .032*blade.x*blade.x) * 255.;
  float fibres = sin(vein) * exp(-.24*fwidth(vein));
  float rim = smoothstep(.91, 1., blade.x);
  diffuseColor.rgb = mix(vec3(.015,.043,.005),vec3(.11,.23,.023),blade.y)
                   * (.71 + .42*blade.x + .14*fibres);
  diffuseColor.rgb += vec3(.24,.24,.055) * (rib*.8 + rim*.42);
`

// A reflection of the real linear lights, projected onto glass and varnish.
// Trace to the fixture height in world space so it moves with the viewer.
export const pendantReflection = `
  float pendants(vec3 p, vec3 ray, float spread) {
    if (ray.y <= .018 || p.y >= 2.61) return 0.;
    float t = (2.61-p.y)/ray.y;
    vec2 hit = p.xz + t*ray.xz;
    vec2 origin = vec2(0.,-1.35);
    vec2 spacing = vec2(5.46,6.05);
    vec2 row = clamp(floor((hit-origin)/spacing+.5),vec2(-1.,0.),vec2(1.));
    vec2 center = origin + row*spacing;
    if (hit.x < -9.) center = vec2(-12.,hit.y < 0. ? -2.8 : 2.5);
    if (hit.x > 9.) center = vec2(12.,7.5);
    vec2 offset = abs(hit-center);
    vec2 d = vec2(max(0.,offset.x-1.44),abs(offset.y-.65));
    float sigma = .006 + spread*t;
    float edge = 1. - smoothstep(.034, .04 + sigma, length(d));
    return edge * (.065/(sigma+.065)) * (1.-smoothstep(5.,9.,t));
  }
`

// The top of Blender's cylinder occupies the upper left UV quadrant in glTF.
export const coffeePattern = `
  vec2 cup = (vUv - vec2(.25, .75)) / .24;
  float radius = length(cup);
  float foam = sin(17.*cup.x+2.7*sin(6.*cup.y))*sin(13.*cup.y-4.*cup.x);
  float crema = smoothstep(.71,.96,radius + .053*foam);
  diffuseColor.rgb = mix(vec3(.068,.021,.005),vec3(.39,.166,.041),crema)
                   * (.97 + .08*foam) * (1.-.52*smoothstep(.956,1.,radius));
`
