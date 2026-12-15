import { attributes, funcs, program, rng } from './gpu.js'

// Galaxies at different depths slide into place with perspective as the
// camera leaves the Local Group. The distribution is illustrative.
const vs =
  funcs +
  `
layout(location=0) in vec3 pos;
layout(location=1) in vec4 pose;
uniform float flight, alpha, scale;
uniform vec2 frame, center;
out vec2 v;
out float tint, opacity, bulge, aspect;
void main(){
  v = vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  float depth = pos.z + flight;
  float z = max(.015,depth);
  float size = (.005 + .022*pow(pose.x,3.7))/z;
  vec2 uv = pos.xy / z;
  aspect = pose.y*.78+.22;
  float angle = pose.z * TAU;
  vec2 offset=rot(angle)*vec2(v.x,v.y*aspect)*size;
  vec2 origin=(2.*center/frame-1.)*vec2(1.,-1.);
  gl_Position=vec4(origin + (uv+offset)*scale*2./frame, .82, 1.);
  opacity=alpha*smoothstep(.01,.07,depth)*(1.-smoothstep(1.15,2.415,z))*(.52+.44*pose.x);
  if (opacity < .002) gl_Position.x=2.;
  tint=pose.w;
  bulge=smoothstep(.53,.99,fract(pose.w*8.751));
}`
const fs =
  funcs +
  `
in vec2 v;
in float tint,opacity,bulge,aspect;
uniform sampler2D galaxy;
out vec4 color;
void main(){
  float d=length(v);
  vec2 uv=rot(tint*7.34)*vec2(v.x, v.y*sign(tint-.52));
  float luma=texture(galaxy,.5+.48*uv).g;
  float haze=exp(-d*5.);
  float disk=pow(luma,1.26)*(1.-smoothstep(.58,1.,d))+.45*haze;
  float spheroid=exp(-d*4.9)*1.38;
  float neb=mix(disk,spheroid,bulge);
  vec3 c=mix(vec3(.61,.76,1.),vec3(1.,.59,.26),tint);
  c=mix(c,vec3(1.,.94,.82),smoothstep(.38,.92,neb));
  color=vec4(c*neb*opacity,0.);
}`

export function makeCluster(gl) {
  const rnd = rng(19900214)
  const field = []
  for (let i = 0; i < 10600; i++) {
    const a = rnd() * Math.PI * 2
    const d = 0.037 + Math.sqrt(rnd()) * 2.38
    field.push(Math.sin(a) * d, Math.cos(a) * d, rnd() * 1.85 - 0.82, rnd(), rnd(), rnd(), rnd())
  }
  const vao = attributes(gl, new Float32Array(field), [3, 4])
  gl.bindVertexArray(vao)
  gl.vertexAttribDivisor(0, 1)
  gl.vertexAttribDivisor(1, 1)
  gl.bindVertexArray(null)
  const paint = program(gl, vs, fs)
  return (scene, center, scale, flight, alpha) => {
    if (!scene.images.spiral || alpha < 0.001) return
    gl.bindVertexArray(vao)
    paint({ frame: scene.frame, center, scale, flight, alpha }, { galaxy: scene.images.spiral })
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, field.length / 7)
    gl.bindVertexArray(null)
  }
}
