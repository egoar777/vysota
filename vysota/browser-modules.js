export const browserModules = {
  'gsap.js': 'gsap/dist/gsap.min.js',
  'scroll.js': 'gsap/dist/ScrollTrigger.min.js',
  'loaders/GLTFLoader.js': 'three/examples/jsm/loaders/GLTFLoader.js',
  'utils/BufferGeometryUtils.js': 'three/examples/jsm/utils/BufferGeometryUtils.js',
  'decoder.js': 'meshoptimizer/meshopt_decoder.mjs',
  'three.js': 'three/build/three.module.min.js',
  ...Object.fromEntries(
    ['cyrillic', 'latin'].map((part) => [
      part + '.woff2',
      '@fontsource-variable/manrope/files/manrope-' + part + '-wght-normal.woff2',
    ]),
  ),
}
