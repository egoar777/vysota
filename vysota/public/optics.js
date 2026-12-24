import * as THREE from 'three'

// The plan and the booking widget render directly. The perspective camera
// keeps radiance and depth until the final pass, including sub-pixel highlights.
export function walkRenderer(renderer, scene, eye) {
  const direct = () => renderer.render(scene, eye)
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float'))
    return { prepare: () => renderer.compileAsync(scene, eye), draw: direct, release() {} }

  const hdr = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1),
    samples: matchMedia('(pointer:coarse)').matches ? 0 : Math.min(2, renderer.capabilities.maxSamples),
  })
  const glow = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const size = new THREE.Vector2()
  const pixel = new THREE.Vector2()
  const lens = new THREE.Vector2()
  const up = new THREE.Vector3()
  const uniforms = {
    up: { value: up },
    frame: { value: hdr.texture },
    depths: { value: hdr.depthTexture },
    highlights: { value: glow.texture },
    clip: { value: new THREE.Vector2(eye.near, eye.far) },
    lens: { value: lens },
    pixel: { value: pixel },
  }
  const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new THREE.PlaneGeometry(2, 2)
  function pass(fragment, toneMapped) {
    return new THREE.Mesh(
      quad,
      new THREE.ShaderMaterial({
        uniforms,
        toneMapped,
        depthTest: false,
        depthWrite: false,
        vertexShader: `
        varying vec2 coord;
        void main() {
          coord = uv;
          gl_Position = vec4(position.xy, 0., 1.);
        }`,
        fragmentShader: `
        uniform sampler2D frame, depths, highlights;
        uniform vec3 up;
        uniform vec2 pixel, clip, lens;
        varying vec2 coord;
        ${fragment}`,
      }),
    )
  }
  const extract = pass(
    `
    void main() {
      vec3 bright = vec3(0.);
      for (int j=0; j<3; j++) for (int k=0; k<3; k++) {
        vec2 uv = coord + pixel * 2. * (vec2(float(j),float(k))-1.);
        bright += clamp((texture2D(frame,uv).rgb - 1.55)*.17,0.,1.);
      }
      gl_FragColor = vec4(bright/9.,1.);
    }`,
    false,
  )
  const compose = pass(
    `
    vec3 surface(vec2 uv) {
      float z = texture2D(depths,uv).r;
      float distance = clip.x*clip.y / (clip.y - z*(clip.y-clip.x));
      return vec3((uv-.5)*lens, -1.) * distance;
    }
    // Estimate short-range occlusion from the actual depth buffer. Choose
    // the nearer derivative on each axis at silhouettes to avoid dark halos.
    float occlusion(vec3 p, float seed) {
      vec3 dx = surface(coord+vec2(pixel.x,0.))-p;
      vec3 dy = surface(coord+vec2(0.,pixel.y))-p;
      vec3 left = p-surface(coord-vec2(pixel.x,0.));
      vec3 down = p-surface(coord-vec2(0.,pixel.y));
      if (abs(left.z)<abs(dx.z)) dx=left;
      if (abs(down.z)<abs(dy.z)) dy=down;
      vec3 n = normalize(cross(dx,dy));
      vec2 dir = vec2(cos(seed),sin(seed));
      float total = 0.;
      for(int i=0;i<14;i++){
        float f = (float(i)+1.)/14.;
        vec2 offset = dir*(.008 + .29*f*f) / (-p.z*lens);
        vec3 delta = surface(coord+offset)-p;
        float len = max(.001,length(delta));
        total += max(0.,(dot(n,delta)-.0018)/len - .07) * (1.-smoothstep(.04,.31,len));
        dir = mat2(-.73737,.67549,-.67549,-.73737)*dir;
      }
      return exp(-.23*total);
    }
    // Follow the reflected sightline over horizontal surfaces. For misses,
    // the material already contains the room probe and facade reflections.
    vec3 reflectRoom(vec3 p, vec3 base, float finish, float noise) {
      vec3 ray = reflect(normalize(p),up);
      float t = .015;
      float stepSize = .015;
      for(int i=0; i<21; ++i) {
        vec3 point = p + ray*t;
        vec2 uv = .5 - point.xy / (lens*point.z);
        vec2 edge = min(uv, 1.-uv);
        if(min(edge.x,edge.y)<.002 || point.z>=-.05) break;
        float gap = surface(uv).z - point.z;
        if(gap>0.) {
          if(gap>stepSize*2.+.08) break;
          float strength = smoothstep(.002,.07,min(edge.x,edge.y)) * exp(-.28*t);
          vec3 light = texture2D(frame,uv).rgb;
          float amount = (1.-finish)*(.28+.38*pow(1.-abs(dot(up,ray)),4.));
          return mix(base, min(light, vec3(3.)), amount*strength);
        }
        stepSize *= 1.26;
        t += stepSize*(.92+.16*noise);
      }
      return base;
    }
    void main() {
      vec3 p = surface(coord);
      vec4 data = texture2D(frame,coord);
      vec3 color = data.rgb;
      float seed = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(data.a<.81 && p.z> -10.) color=reflectRoom(p,color,data.a,seed);
      if (p.z > -22.) color *= occlusion(p,6.283*seed);
      vec3 haze = vec3(0.);
      // Pair adjacent taps of a 5x5 Gaussian using linear texture filtering.
      for(int i=-1; i<=1; i++) for(int j=-1; j<=1; j++){
        vec2 d = vec2(float(i),float(j));
        haze += texture2D(highlights,coord + pixel*6.*1.206*d).rgb * pow(.80293,dot(d,d));
      }
      color += haze * vec3(.054,.041,.030);
      vec2 r = coord-.5;
      color *= 1. - .40*dot(r,r);
      gl_FragColor = vec4(color,1.);
      #include <tonemapping_fragment>
      float y = dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
      gl_FragColor.rgb = max(vec3(0.),mix(vec3(y),gl_FragColor.rgb,1.14)*1.012+.004);
      #include <colorspace_fragment>
      gl_FragColor.rgb += (seed-.5)*.012;
    }`,
    true,
  )

  // Shaders for the linear HDR pass differ from the floor plan shaders.
  // Restore the default target immediately, even if the tour closes mid-load.
  function prepare() {
    renderer.setRenderTarget(hdr)
    try {
      return renderer.compileAsync(scene, eye)
    } finally {
      renderer.setRenderTarget(null)
    }
  }

  function draw() {
    renderer.getDrawingBufferSize(size)
    hdr.setSize(size.x, size.y)
    glow.setSize(Math.ceil(size.x / 6), Math.ceil(size.y / 6))
    pixel.set(1 / size.x, 1 / size.y)
    lens.set(2 / eye.projectionMatrix.elements[0], 2 / eye.projectionMatrix.elements[5])
    renderer.setRenderTarget(hdr)
    direct()
    renderer.setRenderTarget(glow)
    up.setFromMatrixColumn(eye.matrixWorldInverse, 1)
    renderer.render(extract, screen)
    renderer.setRenderTarget(null)
    renderer.render(compose, screen)
  }

  // The plan uses the same renderer but needs neither of the walk buffers.
  function release() {
    hdr.setSize(1, 1)
    glow.setSize(1, 1)
  }
  return { prepare, draw, release }
}
