// Cloudflare Pages serves every other file directly. This route reconstructs
// one seekable MP4 from the small, immutable files produced by the Git build.
// The build replaces this one token with lengths, paths and a strong ETag.
const film = /* FILM_MANIFEST */ null

function requestedRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim())
  // Unsupported range units and multiple ranges fall back to a complete
  // response. This player only requests single byte ranges.
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return { start, end }
}

async function streamMovie(request, env, start, end, output) {
  // Only the first and last fragments can need trimming. Forward whole
  // fragments with native streaming, keeping memory independent of length.
  try {
    let cursor = start
    while (cursor <= end) {
      const part = Math.floor(cursor / film.chunk)
      const lo = cursor - part * film.chunk
      const hi = Math.min(end + 1, (part + 1) * film.chunk) - part * film.chunk
      const url = new URL(film.parts[part], request.url)
      const data = await env.ASSETS.fetch(new Request(url))
      if (data.status !== 200 || !data.body)
        throw new Error('Missing film fragment ' + part + ', HTTP ' + data.status)
      const fullLength = Math.min(film.chunk, film.size - part * film.chunk)
      if (lo === 0 && hi === fullLength) {
        await data.body.pipeTo(output, { preventClose: true })
      } else {
        // A partial fragment is bounded by the 4 MiB build-time chunk size.
        const bytes = await data.arrayBuffer()
        if (bytes.byteLength !== fullLength) throw new Error('Incomplete fragment ' + part)
        const writer = output.getWriter()
        try {
          await writer.write(new Uint8Array(bytes, lo, hi - lo))
        } finally {
          writer.releaseLock()
        }
      }
      cursor += hi - lo
    }
    await output.close()
  } catch (error) {
    // Seeking cancels the previous response. Workerd can report those
    // client disconnects as "Network connection lost." instead of AbortError.
    const message = error?.message || String(error)
    if (error?.name !== 'AbortError' && !/disconnect|cancel|^Network connection lost\.?$/i.test(message)) {
      console.error(JSON.stringify({ event: 'film-stream', message }))
    }
    await output.abort(error).catch(() => {})
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname !== film.url) return env.ASSETS.fetch(request)
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    const { size, etag } = film
    const headers = new Headers({
      'Content-Type': 'video/mp4',
      'Cache-Control': 'public, max-age=600, no-transform',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
      ETag: etag,
    })
    const matches = request.headers.get('If-None-Match')?.split(/\s*,\s*/)
    if (matches?.some((tag) => tag === '*' || tag.replace(/^W\//, '') === etag))
      return new Response(null, { status: 304, headers })
    if (request.method === 'HEAD') {
      headers.set('Content-Length', String(size))
      return new Response(null, { headers })
    }
    const ifRange = request.headers.get('If-Range')
    const range =
      !ifRange || ifRange === etag ? requestedRange(request.headers.get('Range') || '', size) : null
    const { start, end } = range || { start: 0, end: size - 1 }
    if (start > end || start >= size) {
      headers.set('Content-Range', 'bytes */' + size)
      return new Response(null, { status: 416, headers })
    }
    if (range) headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    const length = end - start + 1
    headers.set('Content-Length', String(length))
    const output = new FixedLengthStream(length)
    ctx.waitUntil(streamMovie(request, env, start, end, output.writable))
    return new Response(output.readable, { status: range ? 206 : 200, headers })
  },
}
