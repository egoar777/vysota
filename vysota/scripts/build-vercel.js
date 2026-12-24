import { copyFile, mkdir } from 'node:fs/promises'
import { browserModules } from '../browser-modules.js'

await Promise.all(Object.entries(browserModules).map(async ([name, path]) => {
  const target = new URL('../public/lib/' + name, import.meta.url)
  await mkdir(new URL('.', target), { recursive: true })
  await copyFile(new URL('../node_modules/' + path, import.meta.url), target)
}))
