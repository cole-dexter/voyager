// Tiny WebGL 2 helpers shared by the interactive renderer and the film capture.
export function program(gl, vertex, fragment) {
  const handle = gl.createProgram()
  function attach(kind, source) {
    const shader = gl.createShader(kind)
    gl.shaderSource(shader, '#version 300 es\nprecision highp float;\n' + source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader))
    }
    gl.attachShader(handle, shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER, vertex)
  attach(gl.FRAGMENT_SHADER, fragment)
  gl.linkProgram(handle)
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(handle))
  const loc = {}
  for (let i = 0; i < gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(handle, i)
    loc[name] = gl.getUniformLocation(handle, name)
  }
  return (values, textures = {}) => {
    gl.useProgram(handle)
    for (const key in values) {
      if (!loc[key]) continue
      const x = values[key]
      switch (x.length) {
        case 2:
          gl.uniform2fv(loc[key], x)
          break
        case 3:
          gl.uniform3fv(loc[key], x)
          break
        case 4:
          gl.uniform4fv(loc[key], x)
          break
        case 9:
          gl.uniformMatrix3fv(loc[key], false, x)
          break
        case 16:
          gl.uniformMatrix4fv(loc[key], false, x)
          break
        default:
          gl.uniform1f(loc[key], x)
      }
    }
    let slot = 0
    for (const key in textures) {
      if (!loc[key]) continue
      gl.activeTexture(gl.TEXTURE0 + slot)
      gl.bindTexture(gl.TEXTURE_2D, textures[key])
      gl.uniform1i(loc[key], slot++)
    }
  }
}

export function texture(gl, image, repeat = false) {
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  if (image.data && image.width) {
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      image.width,
      image.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      image.data
    )
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat === true ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.generateMipmap(gl.TEXTURE_2D)
  return tex
}

export async function loadImage(src, priority = 'auto') {
  const image = new Image()
  image.fetchPriority = priority
  image.src = src
  await image.decode()
  return image
}

export function buffer(gl, data, type = gl.ARRAY_BUFFER) {
  const id = gl.createBuffer()
  gl.bindBuffer(type, id)
  gl.bufferData(type, data, gl.STATIC_DRAW)
  return id
}
export function attributes(gl, data, sizes) {
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  buffer(gl, data)
  let offset = 0
  const stride = sizes.reduce((a, b) => a + b) * 4
  sizes.forEach((size, i) => {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset)
    offset += 4 * size
  })
  gl.bindVertexArray(null)
  return vao
}
export function rng(seed = 19770905) {
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
}
export function matMul(a, b) {
  const r = []
  for (let col = 0; col < 9; col += 3) {
    for (let i = 0; i < 3; i++) r.push(a[i] * b[col] + a[i + 3] * b[col + 1] + a[i + 6] * b[col + 2])
  }
  return r
}
export function rotation(x, y, z) {
  const a = Math.cos(x),
    b = Math.sin(x),
    c = Math.cos(y),
    d = Math.sin(y)
  const e = Math.cos(z),
    f = Math.sin(z)
  return matMul(
    [e, f, 0, -f, e, 0, 0, 0, 1],
    matMul([c, 0, -d, 0, 1, 0, d, 0, c], [1, 0, 0, 0, a, b, 0, -b, a])
  )
}
export const quad = `
uniform vec2 frame;
uniform vec4 rect;
out vec2 v;
void main() {
  v = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  gl_Position = vec4((rect.xy * 2. / frame - 1.) * vec2(1.,-1.) + v * rect.zw * 2. / frame, 0., 1.);
}`
export const funcs = `
#define PI 3.14159265359
#define TAU 6.28318530718
float sat(float x) { return clamp(x, 0., 1.); }
float sq(float x) { return x*x; }
mat2 rot(float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, s, -s, c);
}
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx)*.1031);
  p3 += dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
vec2 sphereUV(vec3 n, float spin) {
  return vec2(.5 + atan(n.x,n.z)/TAU + spin, .5-asin(clamp(n.y,-1.,1.))/PI);
}
`
