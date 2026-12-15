import {makeCluster} from "./cluster.js"
import {Deep} from "./deep.js"
import {program, texture, quad, loadImage, attributes, rng} from './gpu.js'
import {skyShader, gasShader, starVertex, starFragment, flightVertex, flightFragment, glowShader, planetShader, stellarShader} from './celestial.js'
import {makeProbe} from './probe.js'
import {clamp, smooth, mix} from './scales.js'

export class Scene {
  constructor(canvas, {capture=false, compact=false} = {}) {
    this.canvas = canvas
    this.capture = capture
    const gl = this.gl = canvas.getContext('webgl2', {
      alpha:false, antialias:true, powerPreference:'high-performance', preserveDrawingBuffer:capture
    })
    if (!gl) throw new Error('WebGL 2 unavailable')
    this.compact = compact || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096
    this.images = {}
    this.paintSky = program(gl,quad,skyShader)
    this.paintStars = program(gl,starVertex,starFragment)
    this.paintTrails = program(gl,flightVertex,flightFragment)
    this.paintGlow = program(gl,quad,glowShader)
    this.paintGas = program(gl,quad,gasShader)
    this.paintPlanet = program(gl,quad,planetShader)
    this.paintStar = program(gl,quad,stellarShader)
    const random = rng(1990)
    this.starCount = 42_000
    const stars = new Float32Array(this.starCount * 6)
    for(let i = 0; i < stars.length; i+=6) {
      stars[i] = random()*2-1
      stars[i+1] = random()*2-1
      stars[i+2] = random()
      stars[i+3] = random()**4
      stars[i+4] = random()
      stars[i+5] = random()
    }
    this.stars = attributes(gl, stars, [3,3])
    this.images.noise = texture(gl,{width:256,height:256,
      data:Uint8Array.from({length:256*256*4},()=>random()*256)},true)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  }

  async load(keys) {
    const gl = this.gl
    await Promise.all(keys.map(async key=>{
      if(this.images[key]) return
      if(key==='probe'){
        this.probe = await makeProbe(gl)
        return
      }
      const ext = key==='rings'?'png':'jpg'
      const small = this.compact && ['day','clouds','night','sky','moon','spiral','andromeda'].includes(key)
      const url = new URL('../assets/images/'+(small?'compact/':'')+key+'.'+ext, import.meta.url)
      const img = await loadImage(url)
      this.images[key] = texture(gl,img, ['sky','spiral','andromeda'].includes(key)?false:'x')
    }))
  }
  async init() {await this.load(['day','clouds','night','sky','probe'])}
  async rest() {
    this.deep = new Deep(this)
    this.cluster = makeCluster(this.gl)
    await Promise.all([this.load(['moon','sun','spiral','andromeda','saturn','rings','jupiter']), this.deep.load()])
  }

  start({time=0, progress=0, shift=[0,0], focus, dark=0, drift=0, dim=1, pixel=1, stars=1, speed=0, travel=progress}={}) {
    const {gl, canvas} = this
    const w=canvas.width, h=canvas.height
    const frame=this.frame=[w,h]
    this.time = time
    this.pixel = pixel
    gl.viewport(0,0,w,h)
    gl.clearColor(.004,.008,.017,1)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    this.paintSky({frame,rect:[w/2,h/2,w/2,h/2],progress,shift,dim,time,drift,dark},{sky:this.images.sky})
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
    if(stars>0) {
      gl.blendFunc(gl.ONE,gl.ONE)
      gl.bindVertexArray(this.stars)
      this.paintStars({frame,focus:focus||[w/2,h/2],progress,shift,time,pixel,
        brightness:stars*(1-dark)*mix(1.18,.38,smooth(4.4,5.45,progress))})
      gl.drawArrays(gl.POINTS,0,this.starCount)
      gl.bindVertexArray(null)
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    }
    if(Math.abs(speed)>.01){
      this.paintTrails({frame,focus:focus||[w/2,h/2],travel,velocity:speed,pixel})
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,720)
    }
  }

  glow(x,y,r,light,alpha=1,spikes=0,flatten=1) {
    if(alpha<=.001) return
    this.paintGlow({frame:this.frame,rect:[x,y,r,r*flatten],light,alpha,spikes})
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP,0,4)
  }
  planet({x,y,r,alpha=1,spin=-.236,tilt=.343,roll=-.19,key='day',light=[-.75,.54,.24]}) {
    if (r<.4 || !this.images[key]) return
    const {frame,time,gl,images} = this
    const earth = key==='day'
    const extend = earth ? 1.78 : 1.01
    this.paintPlanet({frame,rect:[x,y,r*extend,r*extend],time,extend,earth:+earth,light,spin,tilt,roll,
      radius:r,alpha}, {surfaceMap:images[key],clouds:images.clouds,cities:images.night})
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
  }
  star({x,y,r,alpha=1,spin=.55,tilt=.26,red=0}) {
    const {gl,frame,images,time}=this
    if(!images.sun) return
    this.glow(x,y,r*4,red?[1,.08,.02]:[1,.34,.06],alpha*.42)
    this.paintStar({frame,rect:[x,y,2.8*r,2.8*r],time,spin,alpha,tilt,red,radius:r},
      {surfaceMap:images.sun,noiseMap:images.noise})
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
  }

  giant({x,y,r,alpha=1,saturn=false,spin=.13,tilt=.345,roll=.28,light=[-.72,.5,.24]}) {
    const {gl,frame,images}=this
    const surfaceMap = saturn ? images.saturn : images.jupiter
    if(!surfaceMap||!images.rings||r<.7||alpha<.002) return
    const span=saturn?2.36:1.02
    this.paintGas({frame,rect:[x,y,r*span,r*span],span,spin,roll,tilt,light,ringed:+saturn,alpha,radius:r},
      {surfaceMap,rings:images.rings})
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
  }

  // x and y are in pixels from top left. r is the reference half-width
  // of a framed subject. Spin is longitude in turns, orbit is in radians.
  subject(k, {x,y,r,alpha=1,orbit=[0,0],spin,roll,pitch,yaw,tilt,flare=1,subtle=1}={}) {
    if(alpha<.002 || r<.4) return
    const {time:t,frame}=this
    const props = {x,y,r,alpha}
    switch(k){
      case 0: {
        const sun=[-.81,.56,-.12]
        const e=Math.hypot(sun[0],sun[1])
        const sx=x+sun[0]/e*r*.997, sy=y-sun[1]/e*r*.997
        this.glow(sx,sy,r*1.16,[.29,.56,1.],alpha*flare*1.5)
        this.planet({...props,light:sun,spin:(spin??-.236)+t*.00055+orbit[0]/6.283,
          tilt:(tilt??.34)+orbit[1],roll:roll??.13})
        this.glow(sx,sy,r*.74,[.71,.83,1.],alpha*flare*.77,.48)
        break
      }
      case 1:
        this.planet({...props,key:'moon',spin:(spin??.011)+t*.00078+orbit[0]/6.283,
          tilt:(tilt??.1)+orbit[1],roll:roll??-.37,light:[-.74,.41,.36]})
        break
      case 2: case 4:
        this.star({...props,spin:(spin??.55)+t*.0016+orbit[0]/6.283,
          tilt:(tilt??.15)+orbit[1],red:+(k===4)})
        break
      case 3: {
        const sunx=x-r*1.05, suny=y+r*.475
        this.glow(sunx,suny,r*1.25,[1.,.62,.34],alpha*.62*subtle,1.2)
        this.glow(sunx,suny,r*.43,[1.,.92,.82],alpha*1.25*subtle,1.74)
        this.probe?.({frame,x,y,opacity:alpha,unit:r*.302,orbit,
          roll:(roll??.56)+.025*Math.cos(t*.28),pitch:(pitch??.536)+.055*Math.cos(t*.18),
          yaw:(yaw??3.34)+.054*Math.sin(t*.16)})
        break
      }
      default: this.deep?.draw(k,{...props,orbit,spin,roll,pitch,tilt})
    }
  }
}

export function layout(w,h) {
  const narrow = w/h < .92
  const r = narrow ? Math.min(.35*w,.202*h) : Math.min(.216*w,.322*h)
  return {narrow,x:narrow?w*.5:w*.656,y:narrow?h*.316:h*.468,r}
}

export function portrait(scene, {progress=0, orbit=[0,0], drift=[0,0], alpha=1, offset=0} = {}) {
  const [w,h]=scene.frame
  const {x,y,r,narrow}=layout(w,h)
  const a=Math.floor(progress)
  const f=progress-a
  const sizes=[1,.82,.87,1.06,.73,1.256,1.28,1.35,1.024]
  const cx=x+r*drift[0]*.024+(narrow?0:offset)
  const cy=y+r*drift[1]*.024
  const show = (k,scale,opacity,dx=0,dy=0) => {
    if(opacity<.001) return
    scene.subject(k,{x:cx+r*dx,y:cy+r*dy,orbit,r:r*sizes[k]*scale,alpha:opacity*alpha})
  }
  if(progress<0) show(0,Math.exp(-progress*1.75),1)
  else if(f<.0001) show(a,1,1)
  else {
    // The departing body falls toward a vanishing point. A new close-up
    // moves into frame from the far side, along a continuous reverse path.
    const nested=a===4||a>=6
    const retreat = smooth(.015,.86,f)
    const intoFrame = smooth(.12,1,f)
    const departure = (nested?.31:1.07)*retreat
    const diagonal = a%2===0?1:-1
    const xOffset = nested ? .24 : (narrow ? 2.15 : 2.79)
    const towards = 1-intoFrame
    const vanish = Math.exp(-8.96*f*f)
    const approach = 1+(.84+(nested?2.6:0))*towards
    const reveal = smooth(nested?.29:.26,nested?.86:.61,f)
    const leave = 1-smooth(.59,.832,f)
    const oldX = -departure
    const oldY = diagonal*departure*.46
    if(a===5 || a===6) scene.cluster?.(scene,[cx,cy],r*1.66,f*1.16,Math.sin(Math.PI*f)**2*alpha)
    show(a+1,approach,reveal,towards*xOffset,-towards*diagonal*(nested?.15:.67))
    show(a,vanish,leave,oldX,oldY)
    if(a===2 && scene.giant){
      const encounter=smooth(.12,.35,f)*(1-smooth(.52,.68,f))
      const saturn=smooth(.31,.52,f)*(1-smooth(.62,.8,f))
      scene.giant({x:cx+r*(2.91-6.24*f),y:cy-r*(2.18-3.47*f),r:r*.83*Math.exp(-3.73*f),
        spin:-.12+f*.4,tilt:.15,roll:-.25,alpha:alpha*encounter})
      scene.giant({x:cx+r*(3.08-5.1*f),y:cy+r*(2.15-2.27*f),r:r*.79*Math.exp(-3.24*f),
        spin:.36,roll:.33,tilt:.38,saturn:true,alpha:alpha*saturn})
    }
    const strength=smooth(.27,.61,f)*(1-smooth(.61,.89,f))
    scene.glow(cx+r*oldX,cy+r*oldY,r*.54,[.51,.70,1],strength*.76*alpha,.72)
  }
  return {x:cx,y:cy,r}
}
