import { attributes, buffer, program, quad, rotation, rng, funcs, matMul } from './gpu.js'
import { clamp } from './scales.js'

const disk =
  funcs +
  `
in vec2 v;
uniform sampler2D plate, noiseMap;
uniform float alpha, m31, r;
uniform mat3 model;
out vec4 color;
// Intersection of an orthographic camera ray with a rotating galaxy plane.
vec2 diskPoint(vec2 q) {
  vec3 n = model[2];
  float z = -dot(q,n.xy)/n.z;
  return (transpose(model)*vec3(q,z)).xy;
}
vec2 photoUV(vec2 point) {
  if (m31>.5) {
    vec2 p = rot(.443)*vec2(point.x,point.y*.257);
    return vec2(.501,.50)+p*vec2(.452,-.607);
  }
  return vec2(.50,.501)+point*vec2(.488,-.488);
}
void main(){
  vec2 p = diskPoint(v*1.5);
  float d=length(p);
  float taper=1.-smoothstep(.78,1.07,d);
  vec2 uv=photoUV(p);
  vec3 plateColor=texture(plate,uv).rgb;
  float luma=dot(plateColor,vec3(.2126,.7152,.0722));
  vec3 tint=mix(vec3(.44,.636,1.),vec3(1.,.75,.52),smoothstep(.15,.36,plateColor.r-plateColor.b+.085));
  float clouds=texture(noiseMap, p*.5).r*.44+texture(noiseMap,p*1.6).r*.26+texture(noiseMap,p*.16).r*.30;
  float band=sin(atan(p.y,p.x)*2.+6.*log(d+.005)+clouds*.73);
  float dust=smoothstep(-.48,.52,band)*.18+.86;
  vec3 gas=pow(plateColor,vec3(1.32))*vec3(.87,.885,.985)*(.85+.18*m31);
  gas *= dust*(.77+.4*clouds);
  gas += tint * pow(luma,2.)*.21;
  gas *= taper;
  vec2 q=v*1.5;
  float nucleus=length(q*vec2(1.,1.2));
  gas+=vec3(1.,.52,.195)*exp(-nucleus*8.)*.59;
  gas+=vec3(.53,.59,.935)*exp(-length(p)*2.75)*.146;
  color=vec4(gas*alpha,0.);
}`

const dustVS =
  `
layout(location=0) in vec3 point;
layout(location=1) in vec3 choices;
uniform vec2 frame,center;
uniform mat3 model;
uniform sampler2D plate;
uniform float m31,alpha,r,pixel;
out vec3 tint;
out float strength;
` +
  funcs +
  `
void main(){
  vec3 p=point;
  vec2 m=rot(.443)*vec2(point.x,point.y*.257);
  vec2 uv=m31>.5?vec2(.501,.5)+m*vec2(.452,-.607):vec2(.5,.501)+point.xy*vec2(.488,-.488);
  vec3 sampleColor=textureLod(plate,uv,1.8).rgb;
  float power=dot(sampleColor,vec3(.27,.58,.15));
  float l=length(p.xy);
  p.z *= .026 + .146*exp(-l*5.);
  vec3 q=model*p;
  tint = mix(vec3(.39,.59,1.),vec3(1.,.69,.4),smoothstep(.54,.91,choices.z));
  float a=pow(choices.x,8.);
  float spot=smoothstep(.017,.25,power)*(1.-smoothstep(.76,1.,l));
  strength=alpha * (.08 + .33*a) * power * spot * (m31>.5?.49:.83) * (1.+.5*q.z);
  gl_Position=vec4((center/frame*2.-1.)*vec2(1.,-1.)+q.xy*r*2./frame,0.,1.);
  gl_PointSize=clamp((1.37+1.65*a)*r/350.,1.,4.*pixel);
}`
const dustFS = `
in vec3 tint;
in float strength;
out vec4 color;
void main(){
  vec2 p=(gl_PointCoord-.5)*2.;
  color=vec4(strength*tint*exp(-2.5*dot(p,p)),0.);
}`

// The first pass accumulates a luminous density slice from the particle-mesh
// calculation. Mip levels of the density field also provide diffuse starlight.
const webVS = `
layout(location=0) in vec3 position;
uniform mat3 model;
uniform float sphere, size, zoom;
out float closest, power, bright;
void main() {
  vec3 q=position*2.-1.;
  float rad=length(q);
  vec3 p=model*q;
  float z=p.z;
  p.xy*=zoom;
  gl_Position=vec4(p.xy/1.21,0.,1.);
  float rand=fract(143.319*position.x+51.873*position.z);
  closest= .55+.45*z;
  bright=pow(rand,16.);
  if(sphere>.5) {
    power = (1.-smoothstep(.985,1.,rad))*(.26+.72*closest);
  } else {
    power = (1.-smoothstep(.12,.345,abs(z-.04)))*(1.-smoothstep(.69,1.,rad));
    power *= 1.28;
  }
  if(power<.001) gl_Position.x=2.;
  gl_PointSize = clamp(size*(.0036+.0013*rand+.0021*(1.-closest))*zoom,2.6,17.);
}`
const webFS = `
in float closest,power,bright;
out vec4 color;
void main() {
  vec2 p=(gl_PointCoord-.5)*2.;
  float d=dot(p,p);
  float l = exp(-4.8*d);
  float spark = exp(-21.*d)*bright;
  color=vec4(.046*l, .014*l*closest+.34*spark, .028*exp(-2.3*d),0.)*power;
}`
const composite =
  funcs +
  `
in vec2 v;
uniform sampler2D density;
uniform float sphere, alpha, r;
out vec4 color;
void main() {
  vec2 p=v*1.21;
  float d=length(p);
  vec2 uv=.5+.5*v;
  vec3 core=texture(density,uv).rgb;
  vec3 fine=textureLod(density,uv,1.5).rgb;
  vec3 medium=textureLod(density,uv,3.7).rgb;
  vec3 diffuse=textureLod(density,uv,5.45).rgb;
  float mist=(diffuse.r*.78+medium.b*.91);
  float filaments = pow(fine.r*.53+core.r*.76, .79);
  vec3 blue=vec3(.162,.416,.965);
  vec3 gold=vec3(1.,.655,.317);
  vec3 c=vec3(.27,.246,.75)*mist*1.1;
  c+=mix(blue,gold,smoothstep(.042,.43,medium.r*1.35+fine.r)) * filaments * 1.31;
  c+=vec3(1.,.73,.39)*pow(max(0.,core.g),.84)*1.18;
  c+=vec3(.5,.73,1.)*core.r*.13;
  c=1.-exp(-c*1.06);
  if (sphere>.5) {
    float h=abs(d-1.);
    float inner=1.-smoothstep(.995,1.005,d);
    float az=dot(p,vec2(-.57,.8));
    vec3 rim=mix(vec3(.27,.46,.95), vec3(.89,.518,.39),smoothstep(-.62,.61,az));
    c*=exp(-max(.0,d-.98)*32.);
    c+=vec3(.023,.039,.074)*inner;
    c+=rim*exp(-h*13.)*.17;
    c+=rim*exp(-h*82.)*.435;
    c+=vec3(.35,.47,.61)*inner*.29*pow(d,5.);
    c+=vec3(.28,.39,.64)*exp(-h*209.)*.36;
    c+=vec3(.965,.505,.28)*pow(sat(az),7.)*exp(-h*18.)*.25;
  } else {
    c*=1.-smoothstep(.87,1.2,d);
  }
  color=vec4(c*alpha,0.);
}`

export class Deep {
  constructor(scene) {
    const gl = scene.gl
    this.scene = scene
    this.gas = program(gl, quad, disk)
    this.dust = program(gl, dustVS, dustFS)
    this.web = program(gl, webVS, webFS)
    this.finish = program(gl, quad, composite)
    const random = rng(1977)
    const points = new Float32Array(135_000 * 6)
    for (let i = 0; i < points.length; i += 6) {
      const a = random() * Math.PI * 2
      const d = random() ** 0.6
      points[i] = Math.cos(a) * d
      points[i + 1] = Math.sin(a) * d
      points[i + 2] = random() + random() + random() - 1.5
      points[i + 3] = random()
      points[i + 4] = random()
      points[i + 5] = random()
    }
    this.galaxyVAO = attributes(gl, points, [3, 3])
    this.galaxyCount = points.length / 6
    this.fbo = gl.createFramebuffer()
    this.tex = gl.createTexture()
    this.size = 0
  }
  async load() {
    const gl = this.scene.gl
    const response = await fetch(new URL('../assets/models/cosmos.bin', import.meta.url))
    if (!response.ok) throw new Error('Cosmic web data unavailable')
    const coords = new Uint16Array(await response.arrayBuffer())
    this.count = coords.length / 3
    this.webVAO = gl.createVertexArray()
    gl.bindVertexArray(this.webVAO)
    buffer(gl, coords)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 0, 0)
    gl.bindVertexArray(null)
  }
  resize(size) {
    if (this.size === size) return
    const { gl } = this.scene
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0)
    this.size = size
  }
  draw(k, { x, y, r, alpha, orbit, spin = 0, roll, tilt }) {
    const { gl, images, frame, pixel, time } = this.scene
    if (k === 5 || k === 6) {
      const m31 = +(k === 6)
      const plate = m31 ? images.andromeda : images.spiral
      if (!plate) return
      const pitch = clamp((tilt ?? (m31 ? 1.251 : 0.93)) + orbit[1], -1.48, 1.48)
      const model = matMul(
        rotation(pitch, 0, roll ?? (m31 ? 0.445 : -0.285)),
        rotation(0, 0, orbit[0] + spin + time * (m31 ? -0.0015 : 0.0036))
      )
      this.scene.glow(x, y, r * 1.52, [0.21, 0.35, 0.97], alpha * 0.31)
      this.gas(
        { frame, rect: [x, y, 1.5 * r, 1.5 * r], model, r, alpha, m31 },
        { plate, noiseMap: images.noise }
      )
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.bindVertexArray(this.galaxyVAO)
      this.dust(
        { frame, center: [x, y], r, pixel, model, m31, alpha: alpha * clamp((r / 145) ** 2) },
        { plate }
      )
      gl.drawArrays(gl.POINTS, 0, this.galaxyCount)
      gl.bindVertexArray(null)
      this.scene.glow(x, y, 0.74 * r, [1, 0.78, 0.48], alpha * 0.2, 0.06)
      return
    }
    if (!this.webVAO) return
    const sphere = +(k === 8)
    const model = rotation(orbit[1] + 0.1, orbit[0] + spin + time * 0.007, roll ?? -0.32)
    const size = this.scene.capture ? 1392 : 992
    this.resize(size)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo)
    gl.viewport(0, 0, size, size)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.bindVertexArray(this.webVAO)
    this.web({ model, sphere, size, zoom: sphere ? 1 : 1.19 })
    gl.drawArrays(gl.POINTS, 0, this.count)
    gl.bindVertexArray(null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, frame[0], frame[1])
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.finish({ frame, rect: [x, y, r * 1.21, r * 1.21], sphere, alpha, r }, { density: this.tex })
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    if (sphere) this.scene.glow(x, y, 0.21 * r, [0.55, 0.79, 1], alpha, 0.55)
  }
}
