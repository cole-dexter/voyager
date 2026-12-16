import { buffer, loadImage, matMul, program, rotation, texture } from './gpu.js'

const common = `
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 uv;
uniform mat3 model, sun;
vec3 point() { return model * (position - vec3(0., .03, 0.)); }
vec3 shadowPoint(vec3 p) { return (sun*p) * vec3(.19,.19,-.058); }
`
const depthVS =
  common +
  `
void main(){gl_Position = vec4(shadowPoint(point()),1.);}
`
const depthFS = 'void main() {}'
const vs =
  common +
  `
uniform vec2 frame, center;
uniform float size;
out vec3 surfaceNormal;
out vec3 viewPos;
out vec2 coord;
out vec3 shadow;
void main() {
  vec3 p=point();
  vec2 d = center*vec2(1.,-1.)*2./frame-vec2(1.,-1.);
  float w = 1. - p.z/24.;
  gl_Position=vec4(d*w+p.xy*size*2./frame,-p.z*.04,w);
  surfaceNormal=model*normal;
  viewPos = p;
  coord=uv;
  shadow=shadowPoint(p)*.5+.5;
}`
const fs = `
in vec3 surfaceNormal;
in vec3 viewPos;
in vec3 shadow;
in vec2 coord;
uniform sampler2D diffuse, depthMap;
uniform mat3 sun;
uniform float material, opacity;
out vec4 color;

float visibility(float angle){
  if (max(abs(shadow.x-.5),abs(shadow.y-.5))>.498) return 1.;
  float sum=0.;
  float bias = max(.00055, .0012*(1.-angle));
  for(int j=-1;j<=1;j++){
    for(int i=-1;i<=1;i++){
      vec2 pos = shadow.xy+vec2(float(i),float(j))/vec2(textureSize(depthMap,0));
      float test = texture(depthMap,pos).r;
      sum += step(shadow.z-bias,test);
    }
  }
  return sum/9.;
}
void main() {
  vec3 N=normalize(surfaceNormal);
  vec3 V=normalize(vec3(0.,0.,24.)-viewPos);
  if(dot(V,N)<0.) N=-N;
  vec3 L = vec3(sun[0].z,sun[1].z,sun[2].z);
  vec3 H=normalize(L+V);
  vec3 K=normalize(vec3(.85,-.48,-.5));
  vec3 R=reflect(-V,N);
  vec3 albedo=texture(diffuse,coord).rgb;
  bool rod=material==1.;
  if(rod) albedo=vec3(.87,.69,.36);
  bool dish=material==2.;
  if(dish) albedo*=vec3(.96,.954,.925);
  if(material==3.) albedo*=.44;
  float gold=smoothstep(.05,.2,albedo.r-albedo.b);
  float diff=max(0.,dot(N,L));
  float fresnel = pow(1.-max(0.,dot(V,N)),3.);
  float shine = max(0.,dot(N,H));
  float metallic = max(gold, 1.-smoothstep(.19,.65,albedo.g));
  float occ=visibility(diff);
  float lit=occ*pow(diff,.88);
  albedo *= 1. + .025*sin(viewPos.y*193.+viewPos.z*83.)*metallic;
  vec3 key = vec3(1.,.93,.846);
  vec3 fill = vec3(.54,.755,1.);
  vec3 c=albedo*(vec3(.14,.152,.178) + fill*(.17+.39*max(.0,N.x)) + lit*key*1.07);
  float back = pow(max(0.,dot(K,R)),7.)*.47 + pow(max(0.,dot(K,N)),3.)*.21;
  float glint = mix(.18,.63,metallic)*pow(shine,24.) + pow(shine,220.)*.84;
  c += mix(key,vec3(1.,.7,.26),gold)*occ*glint;
  c += fill*(back+fresnel*(.26+.3*max(0.,N.x)))*(.37+.77*metallic);
  c += key*metallic*lit*(.14+.39*fresnel);
  c += vec3(1.,.48,.06)*gold*(.06+.39*lit);
  c = (c-.035)*1.105;
  color=vec4(max(vec3(0.),c)*opacity, opacity);
}`

// Purpose-built reader for NASA's uncompressed Voyager GLB. Its three opaque
// nodes share a translation. The hidden fourth node is the source pivot.
export async function makeProbe(gl) {
  const response = await fetch(new URL('../assets/models/voyager.glb', import.meta.url))
  if (!response.ok) throw new Error('Spacecraft model unavailable')
  const data = await response.arrayBuffer()
  const length = new DataView(data).getUint32(12, true)
  const glb = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, length)))
  const bytes = (id) => {
    const v = glb.bufferViews[id]
    return new Uint8Array(data, 28 + length + (v.byteOffset || 0), v.byteLength)
  }
  const maps = await Promise.all(
    glb.images.slice(0, 3).map(async (image) => {
      const url = URL.createObjectURL(new Blob([bytes(image.bufferView)], { type: image.mimeType }))
      try {
        return texture(gl, await loadImage(url))
      } finally {
        URL.revokeObjectURL(url)
      }
    })
  )
  const parts = glb.meshes
    .slice(0, 3)
    .flatMap((m) => m.primitives)
    .map((p) => {
      const vao = gl.createVertexArray()
      gl.bindVertexArray(vao)
      ;['POSITION', 'NORMAL', 'TEXCOORD_0'].forEach((name, idx) => {
        const accessor = glb.accessors[p.attributes[name]]
        buffer(gl, bytes(accessor.bufferView))
        gl.enableVertexAttribArray(idx)
        gl.vertexAttribPointer(idx, idx === 2 ? 2 : 3, accessor.componentType, false, 0, 0)
      })
      const indices = glb.accessors[p.indices]
      buffer(gl, bytes(indices.bufferView), gl.ELEMENT_ARRAY_BUFFER)
      gl.bindVertexArray(null)
      const material = p.material
      const map = glb.materials[material].pbrMetallicRoughness.baseColorTexture?.index ?? 0
      return { vao, count: indices.count, indexType: indices.componentType, material, map }
    })
  const size = 1536
  const shadow = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, shadow)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.DEPTH_COMPONENT24,
    size,
    size,
    0,
    gl.DEPTH_COMPONENT,
    gl.UNSIGNED_INT,
    null
  )
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  const fbo = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  const drawMesh = program(gl, vs, fs)
  const drawDepth = program(gl, depthVS, depthFS)
  const sun = rotation(0.54, 1.15, 0.3)
  return ({ frame, x, y, unit, opacity, roll = 0.85, pitch = 0.89, yaw = 2.65, orbit = [0, 0] }) => {
    const model = matMul(
      rotation(orbit[1], orbit[0], roll),
      matMul(rotation(pitch, 0, 0), rotation(0, yaw, 0))
    )
    const draw = (p) => {
      gl.bindVertexArray(p.vao)
      gl.drawElements(gl.TRIANGLES, p.count, p.indexType, 0)
    }
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.viewport(0, 0, size, size)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    drawDepth({ model, sun })
    parts.forEach(draw)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.viewport(0, 0, frame[0], frame[1])
    for (const part of parts) {
      drawMesh(
        { model, sun, size: unit, frame, center: [x, y], material: part.material, opacity },
        { diffuse: maps[part.map], depthMap: shadow }
      )
      draw(part)
    }
    gl.bindVertexArray(null)
    gl.disable(gl.DEPTH_TEST)
  }
}
