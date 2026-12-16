// Create a self-contained file for a desktop browser, with no server or bundler.
// The production assets are preserved byte for byte, including the movie.
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { resolve, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const output = resolve(process.argv[2] || '.render/Voyager-offline.html')
const read = (file) => readFileSync(resolve(root, file), 'utf8')
const type = {
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.vtt': 'text/vtt',
}
const tags = []
const scripts = {}
for (const entry of readdirSync(resolve(root, 'assets'), { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue
  const path = resolve(entry.parentPath ?? entry.path, entry.name)
  const key = path.slice(root.length).replaceAll('\\', '/')
  const ext = extname(key)
  if (ext === '.txt') {
    // Keep the licenses with the embedded fonts.
    tags.push('<script type="text/plain" id="' + key + '">' + read(key) + '</script>')
    continue
  }
  if (key === 'assets/share.jpg') continue
  assert.ok(type[ext], 'Missing media type for ' + key)
  const bytes = readFileSync(path).toString('base64')
  tags.push(
    '<script type="application/octet-stream" id="' +
      key +
      '" data-mime="' +
      type[ext] +
      '">' +
      bytes +
      '</script>'
  )
}
for (const script of readdirSync(resolve(root, 'app')).filter((file) => file.endsWith('.js'))) {
  // Embedded modules have blob URLs, so resolve dynamic resource names against
  // the included files. Fail the export if any module still expects a server.
  const source = read('app/' + script)
    .replace(/new URL\(\s*('\.\.\/assets\/[^;]*?),\s*import\.meta\.url\s*\)/g, 'globalThis.voyagerFile($1)')
    .replace(/el\.src = ('assets\/posters\/[^\n]*)/g, 'el.src = globalThis.voyagerFile($1)')
  assert.ok(!source.includes('import.meta.url'), 'Unexpected external resource in ' + script)
  scripts['./' + script] = source
}

// This function runs in the standalone document. Blob URLs give the media
// controls byte-range seeking, captions and an ordinary Save As operation.
async function launch(modules, css) {
  const cache = new Map()
  function resource(path) {
    const key = path.replace(/^\.\.\//, '')
    if (cache.has(key)) return cache.get(key)
    const tag = document.getElementById(key)
    if (!tag) throw new Error('Missing file ' + key)
    const text = tag.textContent
    const parts = []
    // Bound peak memory even on browsers without Uint8Array.fromBase64.
    const step = 256 * 1024
    for (let at = 0; at < text.length; at += step) {
      const block = text.slice(at, at + step)
      if (Uint8Array.fromBase64) parts.push(Uint8Array.fromBase64(block))
      else {
        const bin = atob(block)
        const bytes = new Uint8Array(bin.length)
        for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j)
        parts.push(bytes)
      }
    }
    const url = URL.createObjectURL(new Blob(parts, { type: tag.dataset.mime }))
    cache.set(key, url)
    tag.remove()
    return url
  }
  globalThis.voyagerFile = resource
  const sheet = document.createElement('style')
  sheet.textContent = css.replace(/url\((\.\.\/assets\/[^)]+)\)/g, (_, key) => 'url(' + resource(key) + ')')
  document.head.appendChild(sheet)
  for (const attr of ['src', 'href', 'poster']) {
    const name = 'data-portable-' + attr
    for (const node of document.querySelectorAll('[' + name + ']')) {
      node.setAttribute(attr, resource(node.getAttribute(name)))
      node.removeAttribute(name)
    }
  }
  document.querySelector('video').load()
  // Each of the site's acyclic ES modules is instantiated exactly once.
  const urls = new Map()
  function link(name) {
    if (urls.has(name)) return urls.get(name)
    const code = modules[name].replace(
      /\bfrom '(\.\/[^']+\.js)'/g,
      (_, file) => "from '" + link(file) + "'"
    )
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    urls.set(name, url)
    return url
  }
  await import(link('./main.js'))
  document.getElementById('startup').remove()
}

let html = read('index.html')
  .replace(/<script type="importmap">[\s\S]*?<\/script>/, '')
  .replace(/src="app\/main\.js\?[^"]+"/, 'src="app/main.js"')
  .replace(/<meta\s+property="og:[\s\S]*?\/>\s*/g, '')
  .replace(/<meta name="twitter:card"[^>]*>\s*/g, '')
  .replace(/<link rel="(?:modulepreload|preload|stylesheet)"[^>]*>\s*/g, '')
  .replace(
    '<\/head>',
    '<style id="startup">body{background:#030711;color:white}body>*:not(noscript){visibility:hidden}</style></head>'
  )
  .replace(
    /<noscript>[\s\S]*?<\/noscript>/,
    '<noscript>Enable JavaScript to explore Voyager offline.</noscript>'
  )
  .replace(/\b(src|href|poster)="(assets\/[^"]+)"/g, 'data-portable-$1="$2"')
const arg = (value) => JSON.stringify(value).replaceAll('<', '\\u003c')
const app = '(' + launch.toString() + ')(' + arg(scripts) + ',' + arg(read('app/style.css')) + ')'
const start = '<script type="module">await ' + app + '</script>'
const entry = '<script type="module" src="app/main.js"></script>'
assert.ok(html.includes(entry))
html = html.replace(entry, () => tags.join('\n') + '\n' + start)
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output + '.part', html)
renameSync(output + '.part', output)
console.log(
  'Packed ' +
    Object.keys(scripts).length +
    ' modules and ' +
    tags.length +
    ' assets and licenses in ' +
    output
)
