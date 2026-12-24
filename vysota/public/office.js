import * as THREE from 'three'
import { surfaceLibrary, grain, leafPattern, coffeePattern, pendantReflection } from './finishes.js'
import { sunlight, readModel, readTexture, uploadTextures } from './scene-kit.js'

async function photograph(url, flipY) {
  const image = await readTexture(url, flipY)
  image.colorSpace = THREE.SRGBColorSpace
  image.anisotropy = 4
  return image
}

// These four shots have different elevations. Match the horizon, then give
// the nearest roofs more parallax than the skyline as the visitor moves.
export async function makeView(renderer, night) {
  const directions = ['river', 'avenue', 'west', 'rear']
  const photos = await Promise.all(
    directions.flatMap((name) => [
      photograph('/views/' + name + '.webp'),
      photograph('/views/' + name + '-night.webp').catch(() => photograph('/views/night.webp')),
    ]),
  )
  await uploadTextures(renderer, photos)
  const uniforms = { night }
  directions.forEach((_, i) => {
    uniforms['view' + i] = { value: photos[i * 2] }
    uniforms['dark' + i] = { value: photos[i * 2 + 1] }
  })
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vRay;
      void main(){
        vRay = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix)*position,1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      varying vec3 vRay;
      uniform sampler2D view0,view1,view2,view3;
      uniform sampler2D dark0,dark1,dark2,dark3;
      uniform float night;
      vec3 sky(sampler2D image, sampler2D dark, float a, float h, float horizon) {
        float v = horizon + h * 1.16;
        // Compress the last few degrees near the sill and roll into the sky above.
        if (v<.14) v=.14*exp((v-.14)/.14);
        vec2 uv=clamp(vec2(.5+a*.925,v),vec2(.001),vec2(.999));
        float zenith=smoothstep(.87,1.03,v);
        vec3 day=vec3(0.), evening=vec3(0.);
        if(night<1.){
          vec3 city=texture2D(image,uv).rgb;
          vec3 blue=mix(vec3(.33,.56,.85),vec3(.12,.32,.64),smoothstep(.15,1.3,h));
          day=pow(mix(city,blue,zenith),vec3(1.19))*vec3(1.52,1.68,2.04)+vec3(.025,.034,.037);
        }
        if(night>0.){
          vec3 city=texture2D(dark,uv).rgb;
          evening=mix(city*vec3(1.2,1.24,1.38),vec3(.002,.006,.02),zenith);
        }
        // Blend in perceptual space so the bright daytime sky fades gradually.
        vec3 light=mix(sqrt(day),sqrt(evening),night);
        return light*light;
      }
      void main(){
        vec3 d=normalize(vRay);
        float nearCity=smoothstep(.015,.63,-d.y);
        vec3 shift=cameraPosition-vec3(0.,1.61,0.);
        d=normalize(d+shift*mix(.00018,.008,nearCity));
        float a=atan(-d.x,d.z)/1.57079633;
        float h=atan(d.y,length(d.xz));
        vec3 city;
        if(abs(a)<.526) city=sky(view0,dark0,a,h,.58);
        if(abs(a)>.474 && abs(a)<1.526){
          vec3 adjacent = a>0. ? sky(view1,dark1,a-1.,h,.705) : sky(view2,dark2,a+1.,h,.713);
          city=abs(a)<.526 ? mix(city,adjacent,smoothstep(.474,.526,abs(a))) : adjacent;
        }
        if(abs(a)>1.474){
          vec3 back=sky(view3,dark3,a-sign(a)*2.,h,.78);
          city=abs(a)<1.526 ? mix(city,back,smoothstep(1.474,1.526,abs(a))) : back;
        }
        gl_FragColor=vec4(city,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 32), material)
  sky.frustumCulled = false
  sky.renderOrder = 5
  return sky
}

function presentationScreen() {
  const panel = document.createElement('canvas')
  panel.width = 1024
  panel.height = 576
  const ctx = panel.getContext('2d')
  ctx.fillStyle = '#171c19'
  ctx.fillRect(0, 0, panel.width, panel.height)
  ctx.fillStyle = '#d8ff87'
  ctx.save()
  ctx.translate(211, 218)
  ctx.scale(3.6, 3.6)
  ctx.fill(new Path2D('M1 34 12 13l9-4-13 25zm11 0L27 5l9-4-17 33zm11 0 12-23 4 7-8 16z'))
  ctx.restore()
  ctx.fillStyle = '#fff'
  ctx.font = '750 122px Manrope, sans-serif'
  ctx.fillText('Высота', 378, 333)
  const texture = new THREE.CanvasTexture(panel)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.flipY = false
  return texture
}

// Position signs over the fixed tracks so they stay put as the leaves slide.
function wayfinding(doors) {
  const signs = new THREE.Group()
  const labels = {
    Панорама: 'P-01   Панорама',
    Переговорная: 'M-01   Переговорная',
    'Тихий кабинет': 'B   Тихий кабинет',
    Гостиная: 'Зона отдыха',
  }
  for (const { leaf, x, z, dx, dz } of doors) {
    const name = (leaf.userData.name || leaf.name).split(' • ')[0]
    const panel = document.createElement('canvas')
    panel.width = 768
    panel.height = 156
    const ctx = panel.getContext('2d')
    ctx.fillStyle = '#1b211e'
    ctx.fillRect(0, 0, 768, 156)
    ctx.fillStyle = '#d8ff87'
    ctx.fillRect(0, 0, 13, 156)
    ctx.fillStyle = '#fcfaf3'
    ctx.font = '680 60px Manrope, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(labels[name] || name, 390, 78, 706)
    const map = new THREE.CanvasTexture(panel)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    const width = Math.hypot(dx, dz) - 0.06
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(width, (width * 156) / 768, 0.047),
      new THREE.MeshBasicMaterial({ map, toneMapped: false }),
    )
    sign.position.set(x, 2.62, z)
    sign.rotation.y = Math.atan2(dz, -dx)
    signs.add(sign)
  }
  return signs
}

function keyboard() {
  const panel = document.createElement('canvas')
  panel.width = 960
  panel.height = 384
  const ctx = panel.getContext('2d')
  ctx.fillStyle = '#1b1b1c'
  ctx.fillRect(0, 0, panel.width, panel.height)
  ctx.font = '20px sans-serif'
  ctx.fillStyle = '#e7e7e7'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const legends = [
    '  •••••••••••• ',
    '~1234567890-= ⌫',
    '⇥QWERTYUIOP[]  ',
    ' ASDFGHJKL;  ↵ ',
    '⇧ ZXCVBNM,./ ⇧ ',
    '  ⌥⌘      ⌘ ←↓→',
  ]
  legends.forEach((row, i) => Array.from(row).forEach((ch, j) => ctx.fillText(ch, j * 64 + 32, i * 64 + 32)))
  const texture = new THREE.CanvasTexture(panel)
  texture.flipY = false
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function contactShadow(round) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    uniforms: { roundBase: { value: round } },
    vertexShader: `
      varying vec2 patchUV;
      void main(){
        patchUV=uv;
        vec4 point=vec4(position,1.);
        #ifdef USE_INSTANCING
          point=instanceMatrix*point;
        #endif
        gl_Position=projectionMatrix*modelViewMatrix*point;
      }`,
    fragmentShader: `
      varying vec2 patchUV;
      uniform bool roundBase;
      void main(){
        vec2 p=abs(patchUV*2.-1.);
        float d=roundBase?length(p):length(max(p-.59,vec2(0.)))+.59;
        float contact=.29*(1.-smoothstep(.59,.71,d))+.30*(1.-smoothstep(.52,1.,d));
        gl_FragColor=vec4(.055,.027,.014,contact);
      }`,
  })
}

// Walk24's voxel grids are in floor coordinates, with rows along Z and slices
// along Y. Static occlusion avoids a full-screen depth pass on every frame.
async function volume(name, width, channels) {
  if (!window.DecompressionStream) return null
  const response = await fetch('/models/' + name + '.bin')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const data = new Uint8Array(await new Response(stream).arrayBuffer())
  if (data.length !== ((width * width * width) / 8) * channels) throw Error(name)
  const map = new THREE.Data3DTexture(data, width, width, width / 8)
  map.format = channels === 1 ? THREE.RedFormat : THREE.RGBAFormat
  map.generateMipmaps = channels === 1
  map.minFilter = map.generateMipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

// Reuse the curved footprint of the floor. The underside is visible from
// the office, and both faces block the sun even in the roofless plan.
function slabLighting(scene, slab, occupancy, daylight, maps) {
  slab.updateWorldMatrix(true, false)
  const geometry = slab.geometry
  const finish = new THREE.MeshStandardMaterial({
    name: 'Ceiling',
    side: THREE.BackSide,
    shadowSide: THREE.DoubleSide,
    color: 0xedece7,
    roughness: 0.81,
  })
  if (occupancy && daylight) shade(finish, occupancy, daylight, maps)
  const roof = new THREE.Mesh(geometry, finish)
  slab.matrixWorld.decompose(roof.position, roof.quaternion, roof.scale)
  roof.position.y += 3.64
  roof.castShadow = true
  roof.receiveShadow = true

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  const point = new THREE.Vector3()
  ctx.beginPath()
  for (let i = 0; i < geometry.index.count; i++) {
    const id = geometry.index.getX(i)
    point.fromBufferAttribute(geometry.attributes.position, id).applyMatrix4(slab.matrixWorld)
    const x = 512 + point.x * 25.6
    const y = 512 + point.z * 25.6
    if (i % 3 === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.filter = 'blur(25px)'
  ctx.fillStyle = 'rgba(42,32,20,.32)'
  ctx.fill()
  ctx.filter = 'blur(6px)'
  ctx.fillStyle = 'rgba(42,32,20,.27)'
  ctx.fill()
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }),
  )
  base.rotation.x = -Math.PI / 2
  base.position.set(0.08, -0.21, -0.08)
  base.renderOrder = -1
  scene.add(roof, base)
  return base
}

function shade(m, occupancy, daylight, maps) {
  // Select the receiver by material, then by world height and normal.
  // Chairs, vertical partitions and worktops share materials with the floor.
  const surfaces = { Chalk: 'ground', Felt: 'ground', Oak: 'desks', Ceiling: 'ceiling' }
  const surface = surfaces[m.name]
  const lightMap = maps[surface]
  if (m.name === 'Chalk') {
    m.defines = { ...m.defines, STONE: 1 }
    if (maps.walls) m.defines.WALL_ATLAS = 1
  }
  if (/^(Oak|Walnut)$/.test(m.name)) m.defines = { ...m.defines, VARNISH: 1 }
  if (m.userData.scan) m.defines = { ...m.defines, SCAN: 1 }
  if (/^(Lagoon|Clay|Sage|Felt|Oatmeal|Acoustic|Linen)$/.test(m.name)) m.defines = { ...m.defines, FABRIC: 1 }
  if (m.name === 'Coffee') m.defines = { ...m.defines, COFFEE: 1, USE_UV: 1 }
  if (m.name === 'Standby') m.defines = { ...m.defines, LCD: 1 }
  if (m.name === 'Leaf') m.defines = { ...m.defines, FOLIAGE: 1, USE_UV: 1 }
  if (lightMap) m.defines = { ...m.defines, ['BAKE_' + surface.toUpperCase()]: 1 }
  // Inject after Three's BRDF evaluation so specular highlights, the solar
  // shadow map and self-illuminated screens remain separate from sky light.
  m.onBeforeCompile = (shader) => {
    grain(shader, m)
    shader.uniforms.night = maps.night
    if (m.defines.WALL_ATLAS) {
      shader.uniforms.wallLight = maps.walls.day
      shader.uniforms.wallLamps = maps.walls.dark
      shader.uniforms.wallReady = maps.walls.ready
    }
    if (m.defines.COFFEE)
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', coffeePattern)
    if (m.defines.FOLIAGE)
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', leafPattern)
    if (lightMap) {
      shader.uniforms.surfaceLight = lightMap.day
      shader.uniforms.surfaceLamps = lightMap.dark
      shader.uniforms.lampsReady = lightMap.ready
    }
    shader.uniforms.roomVolume = { value: occupancy }
    shader.uniforms.skyVolume = { value: daylight }
    shader.fragmentShader =
      `
      ${pendantReflection}
      uniform float night;
      uniform bool lampsReady;
      uniform sampler2D surfaceLight, surfaceLamps;
      #ifdef WALL_ATLAS
        uniform bool wallReady;
        uniform sampler2D wallLight, wallLamps;
      #endif
      uniform highp sampler3D roomVolume;
      uniform highp sampler3D skyVolume;
    ` +
      shader.fragmentShader.replace(
        '#include <aomap_fragment>',
        `
      #include <aomap_fragment>
      vec3 N = inverseTransformDirection(nonPerturbedNormal,viewMatrix);
      vec3 finishNormal = inverseTransformDirection(normal,viewMatrix);
      vec3 P = cameraPosition - (vViewPosition * mat3(viewMatrix));
      vec3 coord = (P.xzy + vec3(16.,16.,.0625)) / vec3(32.,32.,4.);
      vec3 axis = N.xzy / vec3(32.,32.,4.);
      float nearAO = textureLod(roomVolume,coord + axis*.105,.65).r;
      float midAO = textureLod(roomVolume,coord + axis*.23,1.95).r;
      float farAO = textureLod(roomVolume,coord + axis*.48,3.05).r;
      float ao = exp(-1.17*nearAO - 1.75*midAO - 2.42*farAO);
      float day = 1.-night;
      float lamps = isOrthographic ? 1. : night;
      vec4 field = texture(skyVolume,coord + axis*.245);
      vec2 skyDirection = (field.gb - vec2(128./255.))*2.;
      float skyLight = max(0.,field.r*(.75+.48*N.y)+dot(N.xz,skyDirection))*day;
      vec3 bounce = vec3(.82,.94,1.17)*skyLight + vec3(1.,.65,.36)*field.a*.86*day;
      // Warm spill from the paired pendant lights over each bank of desks.
      vec2 island = clamp(round((P.xz-vec2(0.,-1.35))/vec2(5.46,6.05)),vec2(-1.,0.),vec2(1.));
      vec2 dist = P.xz - (island*vec2(5.46,6.05)+vec2(0.,-1.35));
      if(P.x < -9.) dist=P.xz-vec2(-12.,P.z>0.?2.5:-2.8);
      if(P.x > 9.) {
        float booth = clamp(round((P.z+1.15)/3.533),-1.,1.);
        dist=P.xz-(P.z>5.?vec2(12.,7.5):vec2(13.38,booth*3.533-1.15));
      }
      if (P.z > 5. && P.x < -9.) dist = P.xz - vec2(-10.52,6.91);
      if (P.z > 7. && P.x >= -9. && P.x < 9.) {
        dist = P.xz - (P.x < -4. ? vec2(-7.96,9.48) : (P.x < -.9 ? vec2(-2.,10.54) : vec2(3.36,8.51)));
      }
      if(P.z < -6.4) {
        float lounge = P.x<2.1 ? -.54 : (P.x<7.88 ? 4.67 : 11.09);
        dist=P.xz-vec2(lounge,-10.9);
        if(P.x < -3.4) {
          float table = P.x<-11.34 ? -13.14 : (P.x<-7.82 ? -9.53 : -6.11);
          dist=P.xz-vec2(table,P.z>-9.3 && P.x<-11.34 ? -7.63 : -10.96);
        }
      }
      float pool = exp(-dot(dist*vec2(.55,.89),dist*vec2(.55,.89)));
      if (isOrthographic) {
        bounce += vec3(.56,.47,.37)*pool*(.25+.75*max(N.y,0.));
      } else {
        vec3 toLamp = normalize(vec3(-dist.x,2.61-P.y,-dist.y));
        float direct = max(0.,dot(N,toLamp));
        bounce += vec3(1.05,.74,.46)*pool*(.23+.77*direct)*lamps;
      }
      if (P.z>5. && P.x < -9.) {
        bounce += vec3(.56,.40,.24)*pool*smoothstep(.72,1.08,P.y)*lamps;
      }
      if (P.z < -12.9 && P.x < -4.) {
        float strip = exp(-9.*abs(P.y-1.54)-2.*abs(P.z+13.63));
        bounce += vec3(4.,2.85,1.64)*strip*lamps;
      }
      // Reflected light in the recessed walnut shelves.
      if(P.z>9.75 && P.z<11.61 && P.x>-1.55 && P.x<-.96){
        float strip = mod(2.51-P.y,.625);
        float falloff = exp(-strip*5.) * smoothstep(9.86,10.06,P.z)
                        * (1.-smoothstep(11.36,11.56,P.z));
        bounce += vec3(4.5,2.1,.81)*falloff*step(P.y,2.52)*lamps;
      }
      vec3 lamp = P-vec3(-2.67,1.16,11.85);
      bounce+=vec3(1.,.51,.17)*max(0.,dot(N,-normalize(lamp)))*.34*lamps/(.04+dot(lamp,lamp));
      reflectedLight.indirectDiffuse = (reflectedLight.indirectDiffuse + material.diffuseColor*bounce)*ao;
      reflectedLight.indirectSpecular *= ao;
      reflectedLight.directDiffuse *= mix(.45,.94,ao);
      #ifdef FABRIC
        reflectedLight.directDiffuse *= .69;
      #endif
      #ifdef LCD
        // A dark anti-glare panel scatters very little direct sunlight.
        reflectedLight.directDiffuse *= .12;
        reflectedLight.directSpecular *= .08;
        vec3 direction = reflect(normalize(P-cameraPosition),N);
        reflectedLight.indirectSpecular += vec3(.014,.023,.032) * ao
          * smoothstep(.05,.96,direction.x+.52*direction.y);
      #endif
      #ifdef COFFEE
        vec3 reflection = reflect(normalize(P-cameraPosition),N);
        reflectedLight.indirectSpecular += vec3(.065,.057,.046)*ao
          * smoothstep(.15,.83,reflection.y);
      #endif

      #ifdef VARNISH
        // The narrow reflected strip and the broad wash of window light
        // separate polished oak from matte textiles even at shallow angles.
        if (!isOrthographic && N.y > .45) {
          vec3 ray = reflect(normalize(P-cameraPosition), finishNormal);
          float lampReflection = pendants(P, ray, .051)*lamps;
          float fresnel = .029 + .18 * pow(1.-saturate(ray.y), 4.);
          float rim = smoothstep(.015,.42,dot(ray.xz,skyDirection)+skyLight*.33)*day;
          float finish = 1.2-smoothstep(.22,.58,roughnessFactor);
          vec3 gleam = vec3(.79,.83,.94)*rim + vec3(6.,4.7,3.2)*lampReflection;
          // Tall glazing reflected in the clear coat. The cone widens
          // across each mullion, breaking up the highlight along the grain.
          if (abs(P.x)>9. && abs(ray.x)>.15 && P.x*ray.x>0.) {
            float t = (15.-abs(P.x))/abs(ray.x);
            vec2 pane = P.zy+t*ray.zy;
            float frame = abs(fract((pane.x+8.)/1.5+.5)-.5);
            float window = smoothstep(.3,.9,pane.y)*(1.-smoothstep(2.8,3.8,pane.y));
            gleam += vec3(2.35,1.97,1.49)*window*(.27+.73*smoothstep(.0,.29,frame))*day;
          }
          reflectedLight.indirectSpecular += gleam * ao * fresnel * finish * N.y;
        }
      #endif
      #ifdef FABRIC
        float grazing = 1.-saturate(dot(normal,normalize(vViewPosition)));
        vec3 nap = sqrt(material.diffuseColor)*vec3(.35,.34,.31);
        reflectedLight.indirectSpecular += nap*ao*grazing*grazing*(.5+skyLight);
      #endif
      #ifdef FOLIAGE
        float tip = smoothstep(.54,1.56,P.y);
        vec3 transmitted = material.diffuseColor * vec3(1.3,1.22,.52)*skyLight*(.1+tip);
        reflectedLight.indirectDiffuse += transmitted;
        reflectedLight.directDiffuse *= vec3(1.1,.88,.61);
      #endif

      // The orthographic Cycles cameras face down at the floor and desks,
      // and up at the ceiling. Reverse the two-stop encoding after sRGB decode.
      #if defined(BAKE_GROUND) || defined(BAKE_CEILING) || defined(BAKE_DESKS)
        vec2 uvLight = P.xz / 32.;
        float weight = 0.;
        #ifdef BAKE_CEILING
          weight = smoothstep(3.60,3.625,P.y);
        #else
          uvLight.y = -uvLight.y;
          #ifdef BAKE_DESKS
            weight = 1. - smoothstep(.001,.006,abs(P.y-.785));
          #else
            weight = 1. - smoothstep(.022,.035,P.y);
          #endif
          weight *= smoothstep(.65,.98,N.y);
        #endif
        vec3 surfaceIrradiance = texture2D(surfaceLight,uvLight+.5).rgb;
        if(night>0. && lampsReady) {
          surfaceIrradiance = mix(surfaceIrradiance,texture2D(surfaceLamps,uvLight+.5).rgb,night);
        }
        vec3 baked = surfaceIrradiance * 4. * material.diffuseColor;
        #ifdef BAKE_DESKS
          // Keep the grain visible beneath the broad window highlights.
          reflectedLight.directSpecular *= 1.-.43*weight;
          reflectedLight.indirectSpecular *= 1.-.23*weight;
        #endif
        #ifdef BAKE_CEILING
          float panel = P.x/.66;
          float span = max(fwidth(panel),.0001);
          float seam = 1.-smoothstep(.0,.006+span,abs(fract(panel+.5)-.5));
          baked *= 1.12*(1.-.72*seam*min(1.,.012/span));
        #endif
        #ifdef BAKE_GROUND
          #ifdef STONE
          if (P.y < .003) {
            // Honed stone slabs with narrow, distance-filtered joints.
            vec2 tile = P.xz / 1.2;
            vec2 pixel = max(fwidth(tile),vec2(.0001));
            vec2 joint = 1.-smoothstep(vec2(0.),pixel+.0016,abs(fract(tile+.5)-.5));
            joint *= min(vec2(1.),.003/pixel);
            float grout = max(joint.x,joint.y);
            // Preserve narrow contact shadows lost during light-map denoising.
            float contact = textureLod(roomVolume,coord+vec3(0.,0.,.025),0.).r;
            baked *= (1.-.37*grout)*(1.-.62*contact);

            // Intersect a reflected eye ray with the pendant plane and glazing.
            // Filter each light over a cone that widens with distance.
            if (!isOrthographic) {
              vec3 view = normalize(P-cameraPosition);
              vec3 ray = reflect(view,normalize(mix(vec3(0.,1.,0.), finishNormal, .53)));
              float travel = 2.61/max(.05,ray.y);
              vec2 hit = P.xz + ray.xz*travel;
              vec2 row = clamp(round((hit-vec2(0.,-1.35))/vec2(5.46,6.05)),vec2(-1.,0.),vec2(1.));
              vec2 offset = abs(hit-row*vec2(5.46,6.05)-vec2(0.,-1.35));
              vec2 delta = vec2(max(0.,offset.x-1.4),offset.y-.65);
              float spread = .07*travel;
              float glow = exp(-dot(delta,delta)/(spread*spread)) / (1.+travel*.35);
              vec2 pane = mix(vec2(-15.,-14.),vec2(15.,10.),step(vec2(0.),ray.xz));
              vec2 reach = abs(pane-P.xz)/max(abs(ray.xz),vec2(.001));
              float distanceToGlass = min(reach.x,reach.y);
              float windowHeight = ray.y * distanceToGlass;
              float windowLight = smoothstep(.1,.8,windowHeight)*(1.-smoothstep(2.7,4.7,windowHeight));
              // Occlude a distant window behind solid partitions and furniture.
              float visibility = 1.;
              for (int i=1; i<=6; i++) {
                float t = float(i)/7.;
                vec3 samplePoint = P + ray*distanceToGlass*t*t;
                vec3 voxel = (samplePoint.xzy+vec3(16.,16.,.0625))/vec3(32.,32.,4.);
                visibility *= 1.-.86*textureLod(roomVolume,voxel,1.+t*2.5).r;
              }
              windowLight *= visibility;
              float fresnel = .035+.55*pow(clamp(1.-ray.y,0.,1.),5.);
              vec3 reflection = vec3(1.6,1.88,2.1)*windowLight*day + vec3(4.4,3.7,2.6)*glow*lamps;
              reflectedLight.indirectSpecular += reflection*fresnel*ao*(1.-grout);
            }
          }
          #endif
        #endif
        // If a night map is unavailable, fade to the local lamps alone.
        if (!lampsReady) weight *= day;
        #ifdef WALL_ATLAS
          // Vertical Cycles receivers face into their rooms. Keep a narrow
          // inset within each atlas row to avoid mip bleed at the baseboard.
          if(abs(N.z)>.98) {
            float row = -1.;
            float center = 0.;
            if (P.x < -9.) {
              center = -12.;
              if(abs(P.z-4.93)<.01) row = 0.;
              if(abs(P.z-.07)<.01) row = 2.;
              if(abs(P.z+5.67)<.01) row = 3.;
            } else if (P.x > 9.) {
              center = 12.;
              if(abs(P.z-5.07)<.01) row = 1.;
              if(abs(P.z+5.67)<.01) row = 4.;
              float booth = clamp(round((P.z+5.53)/3.53333),0.,2.);
              if(abs(P.z+5.53-3.53333*booth)<.01) {
                center = 13.;
                row = 5.+booth;
              }
            }
            if(row>=0.) {
              vec2 wallUV = vec2((P.x-center)/6.1+.5,(row+.5+(P.y-1.82)/3.8125)/8.);
              vec3 wall = texture2D(wallLight,wallUV).rgb;
              if(night>0. && wallReady) wall = mix(wall,texture2D(wallLamps,wallUV).rgb,night);
              baked = wall * 4. * material.diffuseColor;
              weight = wallReady ? 1. : day;
            }
          }
        #endif
        reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse,baked,weight);
        reflectedLight.directDiffuse *= 1.-weight;
      #endif
    `,
      )
    // Mark horizontal wood and polished stone in the HDR target. The
    // opaque alpha used on the plan and by the direct path stays intact.
    if (m.defines.VARNISH || m.defines.STONE) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        #include <opaque_fragment>
        #ifndef TONE_MAPPING
          #ifdef STONE
            if (P.y<.003 && N.y>.99) gl_FragColor.a = .77;
          #else
            if (N.y>.985) gl_FragColor.a = .46 + .4*roughnessFactor;
          #endif
        #endif
      `,
      )
    }
  }
}

export async function prepareOffice(scene, model, renderer, status) {
  const logo = presentationScreen()
  const optional = (error) => {
    console.warn('Освещение интерьера', error)
    return null
  }
  const volumes = renderer.capabilities.isWebGL2
  const lightMaps = volumes ? ['ground', 'ceiling', 'desks', 'walls'] : []
  const [objects, reflection, occupancy, daylight, desktop, finish, ...textures] = await Promise.all([
    readModel('Objects', status),
    photograph('/models/reflections.webp').catch(optional),
    volumes && volume('occupancy', 512, 1).catch(optional),
    volumes && volume('daylight', 128, 4).catch(optional),
    photograph('/views/night.webp', false).catch(optional),
    surfaceLibrary(renderer),
    ...lightMaps.map((name) => photograph('/models/' + name + '.webp').catch(optional)),
  ])
  const night = { value: 0 }
  const maps = { night }
  lightMaps.forEach((name, i) => {
    if (!textures[i]) return
    maps[name] = {
      day: { value: textures[i] },
      dark: { value: null },
      ready: { value: false },
    }
  })
  // The floor, seat map and walkthrough share one set of night textures.
  let lighting
  async function prepareLights() {
    if (!occupancy || !daylight) return
    const names = lightMaps.filter((name) => maps[name])
    const lights = await Promise.all(
      names.map((name) => photograph('/models/' + name + '-night.webp').catch(optional)),
    )
    await uploadTextures(renderer, lights)
    names.forEach((name, i) => {
      maps[name].dark.value = lights[i]
      maps[name].ready.value = Boolean(lights[i])
    })
  }
  if (reflection) {
    reflection.mapping = THREE.EquirectangularReflectionMapping
    scene.environment = reflection
  }
  let base
  const slab = model.children.find((node) => node.userData.name?.includes('Витражи и перекрытие'))
  slab?.traverse((mesh) => {
    if (mesh.material?.name === 'Chalk') {
      base = slabLighting(scene, mesh, occupancy, daylight, maps)
    }
  })
  const overhead = []
  const doors = []
  const materials = new Set()
  const shadow = { Contact: contactShadow(false), RoundContact: contactShadow(true) }
  for (const root of [model, objects])
    root.traverse((o) => {
      if (o.userData.slidingDoor) {
        const [x, z, dx, dz] = o.userData.slidingDoor
        doors.push({ leaf: o, rest: o.position.clone(), x, z, dx, dz })
      }
      if (/^(Светильники|Wi-Fi)/.test(o.name)) overhead.push(o)
      if (!o.isMesh) return
      const m = o.material
      if (shadow[m.name]) {
        o.material = shadow[m.name]
        return
      }
      o.castShadow = m.name !== 'Glass' && m.name !== 'Diffuser'
      o.receiveShadow = m.name !== 'Glass'
      if (materials.has(m)) return
      materials.add(m)
      finish(m)
      m.dithering = true
      m.side = THREE.DoubleSide
      m.envMapIntensity = 0.42
      if (m.map) m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
      if (m.name === 'Glass') {
        m.transparent = true
        m.depthWrite = false
        m.side = THREE.FrontSide
        m.color.set(0xb7d2dc)
        m.metalness = 0.92
        m.roughness = 0.055
        m.envMapIntensity = 1.28
        m.onBeforeCompile = (shader) => {
          shader.uniforms.night = night
          shader.fragmentShader =
            'uniform float night;\n' +
            pendantReflection +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
          float edge = pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
          vec3 point = cameraPosition - vViewPosition*mat3(viewMatrix);
          vec3 ray = reflect(normalize(point-cameraPosition), inverseTransformDirection(normal,viewMatrix));
          float stripe = pendants(point,ray,.006)*night;
          diffuseColor.a = isOrthographic ? .065 : .073 + .41*edge + .55*stripe;
          outgoingLight += vec3(7.,4.8,2.7)*stripe;
          outgoingLight = outgoingLight*vec3(.83,.94,1.) + vec3(.014,.025,.032);
          #include <opaque_fragment>
        `,
            )
        }
        return
      }
      if (m.name === 'PlazaTV' || m.name === 'Retina') {
        m.emissiveMap = m.name === 'PlazaTV' ? logo : desktop
        m.map = null
        m.color.set(0x111618)
        m.roughness = 0.26
        m.emissive.set(0xffffff)
        m.emissiveIntensity = m.emissiveMap ? 0.91 : 0
        return
      }
      if (m.name === 'Keycaps') {
        m.map = keyboard()
        m.color.set(0xffffff)
      }
      if (m.name === 'Leaf') m.roughness = 0.42
      if (m.name === 'Porcelain') {
        m.color.set(0xffefd6)
        m.envMapIntensity = 1.15
      }
      if (m.name === 'Standby') {
        m.envMapIntensity = 0.75
        m.color.set(0x191b1d)
        m.roughness = 0.33
      }
      if (m.name === 'Ink') {
        m.color.set(0x302d29)
        m.roughness = 0.41
      }
      if (m.name === 'Aluminium') {
        m.color.set(0x524e4b)
        m.metalness = 0.52
        m.roughness = 0.31
        m.envMapIntensity = 1.15
      }
      if (m.name === 'Diffuser') {
        m.emissive.set(0xffb06c)
        m.emissiveIntensity = 7.4
      }
      if (m.name === 'Brass') {
        m.metalness = 0.86
        m.roughness = 0.19
        m.envMapIntensity = 1.6
      }
      if (occupancy && daylight) shade(m, occupancy, daylight, maps)
    })
  const strip = new THREE.BoxGeometry(0.018, 0.007, 1.53)
  const led = new THREE.MeshBasicMaterial({ color: 0xffdfae, toneMapped: false })
  for (const height of [0.66, 1.29, 1.9, 2.53]) {
    const light = new THREE.Mesh(strip, led)
    light.position.set(-1.32, height - 0.024, 10.72)
    objects.add(light)
  }
  // The brass shade in P-01 is opaque. Fit a diffuser below its lower rim.
  const bulb = new THREE.MeshStandardMaterial({ color: 0xffecd4, emissive: 0xffae56 })
  const deskLight = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.141, 0.019, 48), bulb)
  deskLight.position.set(-2.67, 1.199, 11.85)
  objects.add(deskLight)
  const signs = wayfinding(doors)
  overhead.push(signs, deskLight)
  scene.add(model, objects, signs)
  const ambient = new THREE.HemisphereLight(0xf3f6ff, 0xf7cca1, daylight && occupancy ? 0.41 : 1.4)
  scene.add(ambient)
  const suns = []
  // Static sun shadows are rendered only on switching between plan and walk.
  // Both sources use the same directions as the Cycles light maps.
  for (const [x, y, z, energy] of [
    [0.92, 0.46, 0.62, 6.4],
    [-1, 0.42, -0.45, 5.1],
  ]) {
    const sun = sunlight(scene, 0xffdaaf, energy, x * 28, y * 28, z * 28)
    suns.push({ sun, energy })
    sun.castShadow = true
    Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 12, bottom: -10, near: 0.1, far: 60 })
    sun.shadow.camera.updateProjectionMatrix()
    const size = Math.min(
      renderer.capabilities.maxTextureSize,
      matchMedia('(pointer:coarse)').matches ? 2048 : 4096,
    )
    sun.shadow.mapSize.set(size, size / 2)
    sun.shadow.normalBias = 0.008
    sun.shadow.bias = -0.00022
  }
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.toneMapping = THREE.AgXToneMapping
  status.textContent = 'Готовим 3D-план…'
  const uploads = [reflection, occupancy, daylight, ...textures]
  scene.traverse(({ material }) => {
    if (material) uploads.push(material.map, material.normalMap, material.roughnessMap, material.emissiveMap)
  })
  await uploadTextures(renderer, uploads)
  const reflections = [...materials].map((m) => [m, m.envMapIntensity])
  const emitters = [...materials].filter((m) => m.name === 'Diffuser')
  const dayAmbient = ambient.intensity
  const daySky = ambient.color.clone()
  const warmSky = new THREE.Color(0xffdbac)
  const ledOff = new THREE.Color(0x9b958c)
  const ledOn = led.color.clone()
  const dayFallback = new THREE.Color(0xdce9f0)
  const nightFallback = new THREE.Color(0x09152d)
  const fallback = new THREE.Color()

  function setNight(value, inside) {
    night.value = value
    renderer.toneMappingExposure = inside ? 1.44 : THREE.MathUtils.lerp(1.91, 1.26, value)
    fallback.lerpColors(dayFallback, nightFallback, value)
    // At night the suns contribute no light. Skip both high-resolution
    // shadow passes, and regenerate them when daylight returns.
    for (const { sun, energy } of suns) {
      sun.intensity = energy * (1 - value)
      if (!sun.castShadow && value < 1) renderer.shadowMap.needsUpdate = true
      sun.castShadow = value < 1
    }
    ambient.color.lerpColors(daySky, warmSky, value)
    ambient.intensity = THREE.MathUtils.lerp(dayAmbient, daylight && occupancy ? 0.53 : 1.7, value)
    for (const [m, intensity] of reflections) m.envMapIntensity = intensity * (1 - 0.76 * value)
    for (const m of emitters) m.emissiveIntensity = inside ? 12 * value : 7.4
    bulb.emissiveIntensity = 6 * value
    led.color.lerpColors(ledOff, ledOn, inside ? value : 1)
  }
  return {
    night,
    prepareLights() {
      return lighting ??= prepareLights()
    },
    setNight,
    inside(show, value = 0) {
      setNight(value, show)
      scene.background = show ? fallback : null
      if (base) base.visible = !show
      for (const item of overhead) item.visible = show
      renderer.shadowMap.needsUpdate = true
    },
    door(x, z) {
      for (const door of doors) {
        const { leaf, rest, dx, dz } = door
        const distance = Math.hypot(x - door.x, z - door.z)
        const open = 1 - THREE.MathUtils.smoothstep(distance, 0.78, 1.09)
        leaf.position.set(rest.x + open * dx, rest.y, rest.z + open * dz)
      }
    },
  }
}
