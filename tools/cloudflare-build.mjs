// Cloudflare Pages builds this directory straight from the GitHub checkout.
// Local previews still serve dist with the ordinary MP4 in its original place.
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../', import.meta.url))
const dist = resolve(root, 'dist')
const output = resolve(root, '.pages')
const worker = readFileSync(resolve(root, 'cloudflare/worker.js'), 'utf8')
const placeholder = '/* FILM_MANIFEST */ null'

export function packageFilm(bytes, chunk = 4 * 1024 * 1024) {
  assert.ok(chunk > 0 && bytes.length > 0)
  const digest = createHash('sha256').update(bytes).digest('hex')
  const parts = []
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const name = '/media/' + digest.slice(0, 20) + '-' + parts.length + '.bin'
    parts.push({ name, body: bytes.subarray(offset, offset + chunk) })
  }
  const manifest = {
    url: '/assets/journey.mp4',
    size: bytes.length,
    chunk,
    etag: '"' + digest + '"',
    parts: parts.map((p) => p.name),
  }
  assert.ok(worker.includes(placeholder))
  return {
    parts,
    script: worker.replace(placeholder, JSON.stringify(manifest)),
    routes: { version: 1, include: [manifest.url], exclude: [] },
  }
}

function build() {
  const movie = resolve(dist, 'assets/journey.mp4')
  const { parts, script, routes } = packageFilm(readFileSync(movie))
  assert.ok(parts.length <= 32, 'The video requires too many asset requests.')
  // Only clean the previous generated Pages directory.
  if (existsSync(output)) {
    assert.ok(existsSync(resolve(output, '_routes.json')), 'Unexpected .pages directory')
    rmSync(output, { recursive: true })
  }
  cpSync(dist, output, {
    recursive: true,
    filter: (file) => file !== movie,
  })
  for (const { name, body } of parts) {
    const file = resolve(output, '.' + name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, body)
  }
  writeFileSync(resolve(output, '_worker.js'), script)
  writeFileSync(resolve(output, '_routes.json'), JSON.stringify(routes))
  console.log('Cloudflare Pages build complete, ' + parts.length + ' video fragments.')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build()
