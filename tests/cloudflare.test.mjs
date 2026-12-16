import { test } from 'node:test'
import assert from 'node:assert/strict'
import { packageFilm } from '../tools/cloudflare-build.mjs'

const bytes = Buffer.from('chapter:earth/movie:first/light/galaxy/nearby-field')
const { parts, script, routes } = packageFilm(bytes, 8)
const worker = (await import('data:text/javascript;base64,' + Buffer.from(script).toString('base64')))
  .default
const base = 'https://voyager.co-dex.io'
const url = '/assets/journey.mp4'

async function request({ headers, method = 'GET', path = url } = {}) {
  const calls = []
  const waits = []
  // The production runtime supplies the length to the response through a
  // FixedLengthStream. TransformStream gives the local test backpressure.
  globalThis.FixedLengthStream = class extends TransformStream {
    constructor(size) {
      super()
      this.size = size
    }
  }
  try {
    const env = {
      ASSETS: {
        fetch(req) {
          const key = new URL(req.url).pathname
          calls.push(key)
          assert.equal(req.headers.get('Range'), null)
          const part = parts.find((p) => p.name === key)
          if (part) return new Response(part.body)
          assert.equal(key, '/index.html')
          return new Response('static')
        },
      },
    }
    const ctx = {
      waitUntil(promise) {
        waits.push(promise)
      },
    }
    const result = await worker.fetch(new Request(base + path, { method, headers }), env, ctx)
    const body = Buffer.from(await result.arrayBuffer())
    await Promise.all(waits)
    return { status: result.status, headers: result.headers, body, calls }
  } finally {
    delete globalThis.FixedLengthStream
  }
}

test('Only the large MP4 uses a function and every byte survives the Pages build', async () => {
  assert.deepEqual(routes, { version: 1, include: [url], exclude: [] })
  assert.ok(parts.every((part) => part.body.byteLength <= 8))
  const full = await request()
  assert.equal(full.status, 200)
  assert.deepEqual(full.body, bytes)
  assert.equal(full.headers.get('accept-ranges'), 'bytes')
  assert.equal(+full.headers.get('content-length'), bytes.length)
  assert.equal(full.headers.get('content-type'), 'video/mp4')
  const head = await request({ method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.body.length, 0)
  assert.equal(head.calls.length, 0)
  assert.equal(+head.headers.get('content-length'), bytes.length)
  const page = await request({ path: '/index.html' })
  assert.equal(String(page.body), 'static')
})

test('Cloudflare media seeks work across fragments, for suffixes, and for invalid ranges', async () => {
  for (const [value, first, end] of [
    ['0-0', 0, 1],
    ['0-7', 0, 8],
    ['2-8', 2, 9],
    ['6-31', 6, 32],
    ['8-16', 8, 17],
    ['19-', 19, bytes.length],
    ['-5', bytes.length - 5, bytes.length],
    ['10-150', 10, bytes.length],
    ['-100', 0, bytes.length],
  ]) {
    const res = await request({ headers: { Range: 'bytes=' + value } })
    assert.equal(res.status, 206)
    assert.equal(res.headers.get('content-range'), 'bytes ' + first + '-' + (end - 1) + '/' + bytes.length)
    assert.equal(+res.headers.get('content-length'), end - first)
    assert.deepEqual(res.body, bytes.subarray(first, end))
    assert.equal(res.calls.length, Math.floor((end - 1) / 8) - Math.floor(first / 8) + 1)
  }
  for (const range of ['100-', '-0', '10-2']) {
    const res = await request({ headers: { Range: 'bytes=' + range } })
    assert.equal(res.status, 416)
    assert.equal(res.headers.get('content-range'), 'bytes */' + bytes.length)
    assert.equal(res.calls.length, 0)
  }
  assert.equal((await request({ method: 'POST' })).status, 405)
})

test('Video validators prevent stitching together two different Git builds', async () => {
  const original = await request({ method: 'HEAD' })
  const tag = original.headers.get('etag')
  const unchanged = await request({ headers: { 'If-None-Match': tag } })
  assert.equal(unchanged.status, 304)
  assert.equal(unchanged.calls.length, 0)
  const stale = await request({ headers: { 'If-Range': '"old"', Range: 'bytes=1-2' } })
  assert.equal(stale.status, 200)
  assert.deepEqual(stale.body, bytes)
  const current = await request({ headers: { 'If-Range': tag, Range: 'bytes=1-2' } })
  assert.equal(current.status, 206)
  assert.deepEqual(current.body, bytes.subarray(1, 3))
})
