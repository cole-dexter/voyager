import { program, texture } from './gpu.js'

// Accumulate the subpixel point spread functions in one additive exposure.
// A canvas draw call per star (often >15,000 every frame) can overwhelm a
// mobile or software renderer, particularly when each changes texture.
function kernel(stops) {
  const values = new Float32Array(1025)
  let at = 0
  for (let i = 0; i < 1024; i++) {
    const r = Math.sqrt(i / 1024)
    while (stops[at + 1][0] < r) at++
    const [a, p] = stops[at],
      [b, q] = stops[at + 1]
    values[i] = p + ((q - p) * (r - a)) / (b - a)
  }
  return values
}
const star = kernel([
  [0, 1],
  [0.19, 1],
  [0.37, 0.71],
  [0.56, 0.29],
  [1, 0],
])
const glow = kernel([
  [0, 1],
  [0.015, 0.98],
  [0.045, 0.74],
  [0.09, 0.49],
  [0.19, 0.25],
  [0.45, 0.075],
  [0.74, 0.02],
  [1, 0],
])
export class LightLayer {
  constructor(colors) {
    this.colors = colors.map((s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)))
    this.surface = document.createElement('canvas')
    this.ctx = this.surface.getContext('2d', { alpha: false, willReadFrequently: true })
  }
  begin(ctx, m) {
    const scale = Math.min(ctx.getTransform().a, Math.sqrt(1800000 / (m.w * m.h)))
    const w = Math.max(1, Math.round(m.w * scale)),
      h = Math.max(1, Math.round(m.h * scale))
    if (w !== this.w || h !== this.h) {
      this.surface.width = this.w = w
      this.surface.height = this.h = h
      this.frame = this.ctx.createImageData(w, h)
      this.rgb = this.frame.data
      this.pixels = new Uint32Array(this.rgb.buffer)
      // Use an opaque black background for additive compositing, including
      // on big-endian devices.
      this.rgb[3] = 255
      this.black = this.pixels[0]
    }
    this.pixels.fill(this.black)
    this.ratio = w / m.w
    this.any = false
  }
  add(x, y, r, tint, alpha, halo = false, aspect = 1) {
    if (alpha < 0.003) return
    const k = this.ratio
    const cx = x * k - 0.5,
      cy = y * k - 0.5
    // Integrate tiny sources over the detector footprint. A minimum radius
    // keeps the center of light moving smoothly between neighboring pixels.
    const size = r * k
    const radius = Math.sqrt(size * size + 0.85)
    const height = Math.max(0.92, radius * aspect)
    const power = alpha * Math.min(1, (size * size + 0.13) / (radius * radius))
    const w = this.w,
      h = this.h
    const shape = halo ? glow : star
    const color = this.colors[tint]
    const red = color[0] * power,
      green = color[1] * power,
      blue = color[2] * power
    const left = Math.max(0, Math.ceil(cx - radius)),
      right = Math.min(w - 1, Math.floor(cx + radius))
    const top = Math.max(0, Math.ceil(cy - height)),
      bottom = Math.min(h - 1, Math.floor(cy + height))
    const rx = 1024 / (radius * radius),
      ry = 1024 / (height * height),
      p = this.rgb
    this.any = true
    for (let v = top; v <= bottom; v++) {
      const dy = (v - cy) * (v - cy) * ry
      for (let u = left, j = (v * w + left) * 4; u <= right; u++, j += 4) {
        const d = (u - cx) * (u - cx) * rx + dy
        if (d >= 1024) continue
        const falloff = shape[d | 0]
        p[j] += red * falloff
        p[j + 1] += green * falloff
        p[j + 2] += blue * falloff
      }
    }
  }
  show(ctx, m) {
    if (!this.any) return
    this.ctx.putImageData(this.frame, 0, 0)
    ctx.globalAlpha = 1
    ctx.drawImage(this.surface, 0, 0, m.w, m.h)
  }
}

// When the terrain and HUD are on separate canvases, accumulate the point
// population directly into the 3D framebuffer. Upload once per frame.
const vertex = `
layout(location=0) in vec4 point;
layout(location=1) in vec4 light;
uniform vec2 frame;
uniform float pixel;
out vec3 radiance;
out vec2 extent;
out float halo;
void main(){
  float r=abs(point.z)*pixel;
  float diameter=sqrt(r*r+.85)*2.;
  float side=ceil(diameter+1.);
  gl_PointSize=side;
  gl_Position=vec4((point.xy/frame*2.-1.)*vec2(1.,-1.),0.,1.);
  extent=vec2(side/diameter,side/max(1.84,diameter*point.w));
  radiance=light.rgb*light.a*(r*r+.13)/(r*r+.85);
  halo=step(point.z,0.);
}`
const fragment = `
in vec3 radiance;
in vec2 extent;
in float halo;
out vec4 color;
void main(){
  vec2 q=(gl_PointCoord-.5)*2.*extent;
  float d=length(q);
  float core=1.-smoothstep(.12,.88,d);
  float glow=(.72*exp(-12.*d)+.38*exp(-3.65*d))*(1.-smoothstep(.72,1.,d));
  color=vec4(radiance*mix(core,glow,halo),0.);
}`
// Emit transparent black outside a luminous patch, irrespective of the
// source image's alpha. This preserves the sky as large gas shells recede.
const planeVS = `
uniform vec2 frame;
uniform vec4 rect;
uniform float angle;
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID&1,gl_VertexID>>1);
  vec2 v=(uv*2.-1.)*rect.zw;
  float s=sin(angle),c=cos(angle);
  vec2 p=rect.xy+mat2(c,s,-s,c)*v;
  gl_Position=vec4((p/frame*2.-1.)*vec2(1.,-1.),0.,1.);
}`
const planeFS = `
in vec2 uv;
uniform sampler2D imageMap;
uniform float alpha;
out vec4 color;
void main(){
  vec4 data=texture(imageMap,uv);
  color=vec4(data.rgb*data.a*alpha,0.);
}`

export class PointBuffer {
  constructor(gl, colors) {
    this.gl = gl
    this.colors = colors.map((s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255))
    this.draw = program(gl, vertex, fragment)
    this.plane = program(gl, planeVS, planeFS)
    this.textures = new Map()
    this.vao = gl.createVertexArray()
    this.buffer = gl.createBuffer()
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.enableVertexAttribArray(0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0)
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16)
    gl.bindVertexArray(null)
    this.vertices = new Float32Array(32768 * 8)
    gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW)
  }
  picture(ctx, image, point, r, alpha, angle = 0, ratio = 1) {
    if (!image || r < 0.45 || alpha <= 0.002) return
    const gl = this.gl
    if (!this.textures.has(image)) this.textures.set(image, texture(gl, image))
    this.plane(
      { frame: this.frame, rect: [...point, r, r * ratio], angle, alpha },
      { imageMap: this.textures.get(image) }
    )
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  begin(ctx, m) {
    this.count = 0
    this.frame = [m.w, m.h]
  }
  add(x, y, r, tint, alpha, halo = false, aspect = 1) {
    if (alpha < 0.003) return
    const color = this.colors[tint]
    let i = this.count
    if (i >= this.vertices.length) {
      const more = new Float32Array(this.vertices.length * 2)
      more.set(this.vertices)
      this.vertices = more
      this.grew = true
    }
    const data = this.vertices
    data[i++] = x
    data[i++] = y
    data[i++] = halo ? -r : r
    data[i++] = aspect
    data[i++] = color[0]
    data[i++] = color[1]
    data[i++] = color[2]
    data[i++] = alpha
    this.count = i
  }
  show(ctx, m) {
    if (!this.count) return
    const gl = this.gl
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    if (this.grew) {
      gl.bufferData(gl.ARRAY_BUFFER, this.vertices.byteLength, gl.DYNAMIC_DRAW)
      this.grew = false
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertices, 0, this.count)
    gl.blendFunc(gl.ONE, gl.ONE)
    this.draw({ frame: [m.w, m.h], pixel: gl.drawingBufferWidth / m.w })
    gl.drawArrays(gl.POINTS, 0, this.count / 8)
    gl.bindVertexArray(null)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }
}
