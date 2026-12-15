import {Scene, layout, portrait} from './scene.js'
import {launchArc, drawRuler} from './measure.js'
import {LAST, clamp, mix, smooth, landmarks, lightTime, voyager, spanAt, formatSpan} from './scales.js'
import {credits} from './sources.js'

const byId = id => document.getElementById(id)
const app=byId('app'), root=byId('viewport'), sky=byId('sky'), marks=byId('marks')
const ctx=marks.getContext('2d'), story=byId('story'), pin=byId('probe-tag')
const ruler=document.querySelector('.ruler'), slider=byId('slider'), poster=byId('posters')
const film=byId('film'), movie=film.querySelector('video'), details=byId('details')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
let stops=landmarks()
let scale=false, p=0, target=0, selected=-1, transition=null
let spin=[0,0], drift=[0,0], driftGoal=[0,0]
let w=0,h=0,dpr=1,renderRatio=1
let scene, mode='loading', seconds=0, dirty=true
let previous=0, lastPaint=0, raf, settleTimer, lastRefresh=0
const pointers=new Map()
let gesture=null, movingSlider=false
let motionP=p,velocity=0, lastTransition=0

function selectLocation() {
  const hash=location.hash.slice(1)
  const n=stops.findIndex(s=>hash.endsWith(s.id))
  if(n>=0){p=target=n;scale=hash.startsWith('scale/')}
}
selectLocation()

const buttons=stops.map((s,i)=>{
  const b=document.createElement('button')
  b.type='button'
  b.className='stop-button'
  b.style.left=i/LAST*100+'%'
  b.innerHTML='<i></i><span>'+s.label+'</span>'
  b.setAttribute('aria-label','Go to '+s.name)
  b.addEventListener('click',()=>go(i))
  byId('landmarks').append(b)
  return b
})
for(let i=0;i<=16*LAST;i++){
  const tick=document.createElement('b')
  if(i%16===0) tick.className='stop'
  else if(i%4===0) tick.className='major'
  byId('ticks').append(tick)
}

function announce(i) {
  const s=stops[i]
  byId('announcement').textContent=s.name+', '+s.metric+' '+s.unit+' '+s.measure
}
function updateStory(force=false) {
  const i=clamp(Math.round(p),0,LAST)
  if(selected!==i||force) {
    selected=i
    const s=stops[i]
    byId('title').textContent=s.name
    byId('region').textContent=s.tag
    byId('value').textContent=s.metric+' '+s.unit
    byId('measure-name').textContent=s.measure
    byId('copy').textContent=s.copy
    story.dataset.length=s.name.length>12?'long':s.name.length>9?'wide':s.name.length>5?'medium':'short'
    document.querySelector('.stat use').setAttribute('href',[1,2,3,4,6].includes(i)?'#range':'#dimension')
    root.setAttribute('aria-label',scale?'A measured scale spanning '+formatSpan(spanAt(stops,p)):'View of '+s.name+' in space')
    buttons.forEach((b,j)=>{
      b.setAttribute('aria-current',String(j===i))
      b.classList.toggle('passed',j<i)
      b.classList.toggle('hide-label',j!==i && Math.abs(j-i)===1 && (w<620||i%2===1))
    })
    byId('in').disabled=target<=(scale?0:-.33)
    byId('out').disabled=target>=LAST
  }
  const delta=Math.max(p,0)-i
  const dragging = movingSlider && !scale
  if(!scale && p>0 && Math.abs(delta)>.12 && dragging) {
    byId('value').textContent=formatSpan(spanAt(stops,p))
    byId('measure-name').textContent='zoom span'
  } else {
    byId('value').textContent=stops[i].metric+' '+stops[i].unit
    byId('measure-name').textContent=stops[i].measure
  }
  const fade=smooth(.24,.505,Math.abs(delta))
  if(!scale) {
    story.style.opacity=1-fade*(dragging?.19:.85)
    story.style.transform='translateY('+(-delta*21*fade)+'px)'
  }
  const normalized=clamp(p/LAST)
  ruler.style.setProperty('--pos',normalized*100+'%')
  if(!movingSlider) slider.value=normalized*LAST
  slider.setAttribute('aria-valuetext',scale?formatSpan(spanAt(stops,p)):stops[i].name)
}
function updateMode() {
  app.classList.toggle('scale',scale)
  byId('mode').setAttribute('aria-pressed',String(scale))
  byId('mode').querySelector('use').setAttribute('href',scale?'#planet':'#measure')
  byId('mode').querySelector('span').textContent=scale?'Close-ups':'True scale'
  byId('distance').hidden=!scale
  updateStory(true)
  invalidate()
}
function recordLocation() {
  const id=stops[selected].id
  const hash=scale?'#scale/'+id:selected?'#'+id:''
  try { history.replaceState(null,'',location.pathname+location.search+hash) } catch {}
  announce(selected)
}
function go(to,{instant=false,duration,absolute=false}={}) {
  clearTimeout(settleTimer)
  const next=clamp(to,scale?0:-.34,LAST)
  const distance=Math.abs(p-next)
  target=next
  if(Math.abs(p-next)>.08 && !absolute) {
    spin=[0,0]
  }
  const start=performance.now()
  const ms=duration??(scale?740+distance*300:970+distance*390)
  if(reduced.matches||instant||distance<.0001){
    p=next
    transition=null
    updateStory(true)
    if(!movingSlider&&!absolute) recordLocation()
  } else {
    transition={from:p,to:next,start,duration:ms,absolute}
  }
  byId('in').disabled=next<=(scale?0:-.33)
  byId('out').disabled=next>=LAST
  invalidate()
}
function step(dir) {
  if(dir<0 && target<=.01) go(scale?0:-.34)
  else go(dir>0 ? Math.floor(target+.001)+1 : Math.ceil(target-.001)-1)
}
function changeMode() {
  scale=!scale
  go(scale?Math.max(0,p):Math.round(p),{instant:true})
  updateMode()
  recordLocation()
}
byId('mode').onclick=changeMode
byId('home').onclick=()=>{
  spin=[0,0]
  if(scale) {scale=false;updateMode()}
  go(0)
}
byId('in').onclick=()=>step(-1)
byId('out').onclick=()=>step(1)
pin.onclick=()=>go(3)
window.addEventListener('hashchange',()=>{
  selectLocation()
  go(location.hash?target:0,{instant:true})
  updateMode()
})

// Load the appropriate fallback portrait immediately, even while a high
// resolution WebGL texture or the spacecraft geometry is still decoding.
const posters=new Map()
const preview={
  frame:[1,1],
  subject(k,{x,y,r,alpha}) {
    if(!posters.has(k)) {
      const el=new Image()
      el.alt=''
      el.src='assets/posters/'+k+'.webp'
      posters.set(k,el)
      poster.appendChild(el)
    }
    const img=posters.get(k)
    const width=r*2048/504
    img.style.display='block'
    img.style.width=width+'px'
    img.style.height=(r*1760/504)+'px'
    img.style.opacity=alpha
    img.style.left=x+'px'
    img.style.top=y+'px'
  },
  glow(){}
}
function posterFrame() {
  for (const img of posters.values()) img.style.display='none'
  if(scale) return
  preview.frame=[w,h]
  portrait(preview,{progress:p,orbit:spin,drift})
}

function resize(){
  w=root.clientWidth
  h=root.clientHeight
  dpr=Math.min(devicePixelRatio||1,2)
  renderRatio=Math.min(dpr,Math.sqrt(3_900_000/(w*h)))
  if(mode==='software') renderRatio=Math.min(renderRatio,Math.sqrt(1_350_000/(w*h)))
  marks.width=Math.round(w*dpr)
  marks.height=Math.round(h*dpr)
  sky.width=Math.round(w*renderRatio)
  sky.height=Math.round(h*renderRatio)
  ctx.setTransform(dpr,0,0,dpr,0,0)
  updateStory(true)
  invalidate()
}
function invalidate(){
  dirty=true
  if(raf==null && !document.hidden) raf=requestAnimationFrame(tick)
}
function tick(now) {
  raf=null
  if(document.hidden||film.open||details.open) {previous=0; return}
  const dt=previous?Math.min(.115,Math.max(.001,(now-previous)/1000)):0
  if(!reduced.matches) {
    seconds+=dt
    const factor=1-Math.exp(-dt*5)
    drift=drift.map((v,i)=>mix(v,driftGoal[i],factor))
  }
  previous=now
  if(transition) {
    const a=transition
    const u=clamp((now-a.start)/a.duration)
    const ease=a.absolute?1-(1-u)**3:smooth(0,1,u)
    p=mix(a.from,a.to,ease)
    if(u>=1){
      transition=null
      p=a.to
    }
    updateStory()
    if(!transition && !a.absolute && !movingSlider) recordLocation()
    dirty=true
  }
  if(now-lastRefresh>60000) {stops=landmarks();lastRefresh=now;updateStory(true)}
  const motion=!reduced.matches && mode!=='fallback'
  const interval=mode==='software'?100:1000/40
  if(dirty||motion&&now-lastPaint>=interval) {
    const elapsed=Math.max(1,now-lastPaint)
    const difference=Math.abs(p-motionP)
    motionP=p
    const inTransit=Math.sin(Math.PI*Math.max(p,0))**2
    velocity=mix(velocity,clamp(difference/elapsed*850),1-Math.exp(-elapsed/105))
    if(difference>.001) lastTransition=now
    if(now-lastTransition>450) velocity=0
    const speed=scale||reduced.matches?0:inTransit*(.08+.65*velocity)
    lastPaint=now
    ctx.clearRect(0,0,w,h)
    if(mode==='loading'||mode==='fallback'){
      posterFrame()
    } else {
      const l=layout(sky.width,sky.height)
      scene.start({time:seconds,progress:p,shift:drift,focus:[l.x,l.y],speed,dark:scale?.49:0,
        dim:scale?.31:1,stars:scale?.62:1,pixel:Math.max(.9,Math.min(renderRatio,sky.height/855))})
      if(!scale) portrait(scene,{progress:p,orbit:spin,drift})
    }
    const live=mode==='live'||mode==='software'
    if(scale){
      const result=drawRuler(ctx,live?scene:null,{w,h,stops,progress:p,dpr:renderRatio,time:seconds})
      if(byId('span').textContent!==result.label) byId('span').textContent=result.label
      if(byId('ratio').textContent!==result.ratio) byId('ratio').textContent=result.ratio
    } else if(p<.215) {
      const l=layout(w,h)
      l.x+=l.r*drift[0]*.024
      l.y+=l.r*drift[1]*.024
      if(p<0) l.r*=Math.exp(-p*1.75)
      launchArc(ctx,{w,h,frame:l,orbit:spin,time:seconds,progress:p,pin,compact:reduced.matches})
    } else pin.hidden=true
    dirty=false
  }
  if(motion||transition||dirty) raf=requestAnimationFrame(tick)
}
function fallback(err){
  mode='fallback'
  spin=[0,0]
  seconds=0
  app.classList.add('fallback')
  app.classList.remove('ready')
  byId('instructions').textContent='Scroll, pinch or swipe to zoom. Use the buttons, timeline or arrow keys to visit landmarks. This device is displaying still views from the 3D scenes.'
  console.warn('Using pre-rendered portraits.',err.message)
  invalidate()
}
async function boot() {
  try {
    scene = new Scene(sky)
    await scene.init()
    const driver=scene.gl.getExtension('WEBGL_debug_renderer_info')
    const gpu=driver&&scene.gl.getParameter(driver.UNMASKED_RENDERER_WEBGL)
    const available=/swiftshader|llvmpipe|software/i.test(gpu)?'software':'live'
    const rest=scene.rest()
    if(p>=.01) await rest
    mode=available
    resize()
    invalidate()
    requestAnimationFrame(()=>app.classList.add('ready'))
    await rest
    invalidate()
  } catch(e){fallback(e)}
}
sky.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback(new Error('Graphics context lost'))})
sky.addEventListener('webglcontextrestored',()=>{app.classList.remove('fallback');mode='loading';boot()})
window.addEventListener('resize',resize)
document.addEventListener('visibilitychange',()=>{previous=0;invalidate();syncSound()})
reduced.addEventListener('change',invalidate)
function resetIdle(dir) {
  clearTimeout(settleTimer)
  settleTimer=setTimeout(()=>{
    if(scale) {
      if(Math.abs(target-Math.round(target))<.038) go(Math.round(target),{duration:160})
      else recordLocation()
      return
    }
    let dest=Math.round(target)
    if(target<-.075) dest=-.34
    else if(dir>0 && target-dest>.145) dest++
    else if(dir<0 && dest-target>.145) dest--
    go(dest,{duration:460+380*Math.abs(p-dest)})
  },175)
}
app.addEventListener('wheel',e=>{
  if(film.open||details.open) return
  e.preventDefault()
  const amount=(Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX)*
    (e.deltaMode===1?30:e.deltaMode===2?500:1)
  if(!amount) return
  const n=clamp(amount*(e.ctrlKey?.009:scale?.00125:.00236),-.51,.51)
  const dir=Math.sign(n)
  if(!scale && Math.abs(amount)>=80 && Math.abs(amount)<=140 && Number.isInteger(amount) && !e.ctrlKey) {
    step(dir)
    return
  }
  if(!scale) spin=[0,0]
  go(target+n,{absolute:true,duration:180})
  resetIdle(dir)
},{passive:false})

slider.addEventListener('pointerdown',e=>{
  movingSlider=true
  spin=[0,0]
  transition=null
  clearTimeout(settleTimer)
  slider.setPointerCapture(e.pointerId)
})
slider.addEventListener('input',()=>go(+slider.value,{absolute:true,instant:true}))
function releaseSlider(){
  if(!movingSlider) return
  movingSlider=false
  if(scale && Math.abs(p-Math.round(p))>.078){recordLocation();return}
  go(Math.round(p),{duration:450})
}
slider.addEventListener('pointerup',releaseSlider)
slider.addEventListener('lostpointercapture',releaseSlider)

function spread() {
  const [a,b]=pointers.values()
  return Math.hypot(a[0]-b[0],a[1]-b[1])
}
root.addEventListener('pointerdown',e=>{
  if(e.button!==0) return
  clearTimeout(settleTimer)
  pointers.set(e.pointerId,[e.clientX,e.clientY])
  root.setPointerCapture(e.pointerId)
  app.classList.add('drag')
  const pinch=pointers.size>1
  gesture={x:e.clientX,y:e.clientY,p,spin:spin.slice(),pinch,distance:pinch?Math.max(8,spread()):0}
})
app.addEventListener('pointermove',e=>{
  if(!gesture||!pointers.has(e.pointerId)){
    if(e.pointerType==='mouse') driftGoal=[e.clientX/w*2-1,e.clientY/h*2-1]
    return
  }
  pointers.set(e.pointerId,[e.clientX,e.clientY])
  const g=gesture
  if(g.pinch) {
    if(pointers.size>=2) go(g.p-Math.log(Math.max(1,spread())/g.distance)*.92,{instant:true,absolute:true})
    return
  }
  const dx=e.clientX-g.x, dy=e.clientY-g.y
  if(!g.action&&Math.hypot(dx,dy)>6){
    g.action=scale||mode==='fallback'||(e.pointerType!=='mouse'&&Math.abs(dy)>1.25*Math.abs(dx))?'zoom':'orbit'
  }
  if(g.action==='zoom'){
    const travel=Math.abs(dy)>Math.abs(dx)?-dy:-dx
    go(g.p+travel/Math.min(395,h*.41),{instant:true,absolute:true})
  } else if(g.action==='orbit'){
    const r=layout(w,h).r
    spin=[g.spin[0]-dx/r,g.spin[1]+dy/r]
    spin[1]=clamp(spin[1],-1.37,1.16)
    invalidate()
  }
})
function release(e) {
  pointers.delete(e.pointerId)
  if(pointers.size||!gesture) return
  app.classList.remove('drag')
  if(gesture.pinch||gesture.action==='zoom') resetIdle(Math.sign(p-gesture.p))
  gesture=null
}
root.addEventListener('pointerup',release)
root.addEventListener('pointercancel',release)
root.addEventListener('lostpointercapture',release)
root.addEventListener('dblclick',()=>{spin=[0,0];invalidate()})

window.addEventListener('keydown',e=>{
  if(details.open||film.open||e.ctrlKey||e.altKey||e.metaKey) return
  switch(e.key){
    case 'ArrowRight':case 'ArrowDown':case 'PageDown':case '-':case '_':step(1);break
    case 'ArrowLeft':case 'ArrowUp':case 'PageUp':case '=':case '+':step(-1);break
    case 'Home':go(0);break
    case 'End':go(LAST);break
    case 'Escape':if(scale) changeMode(); else {spin=[0,0];invalidate()}break
    default:return
  }
  e.preventDefault()
})

const ambient=new Audio()
ambient.preload='none'
ambient.loop=true
ambient.volume=.54
ambient.src='assets/audio/orbit.mp3'
let sound=false
function syncSound(){
  byId('sound').setAttribute('aria-pressed',String(sound))
  byId('sound').querySelector('.sound-label').textContent=sound?'Sound on':'Sound off'
  byId('sound').title='Turn sound '+(sound?'off':'on')
  byId('sound').setAttribute('aria-label',byId('sound').title)
  if(sound&&!film.open&&!document.hidden){
    ambient.play().catch(e=>{
      if(e.name==='AbortError') return
      sound=false
      syncSound()
      byId('announcement').textContent='Sound could not start on this device.'
    })
  } else ambient.pause()
}
byId('sound').onclick=()=>{sound=!sound;syncSound()}
byId('watch').onclick=()=>{
  film.showModal()
  syncSound()
  movie.currentTime=0
  movie.play().catch(()=>{})
}
byId('about').onclick=()=>{
  const s=stops[selected]
  byId('entry').textContent=s.name
  byId('entry-text').textContent=s.note
  const v=voyager()
  const stamp=new Date(v.date).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'})
  byId('signal').textContent='For '+stamp+', NASA JPL Horizons estimates '+(v.km/1e9).toFixed(3)+' billion km from Earth’s center. The one-way light time is '+lightTime(v.lightSeconds)+'. The explorer interpolates four-day predictions from 2024 through 2039. The film uses December 15, 2026.'
  byId('credits').innerHTML=credits
  details.showModal()
  details.querySelector('.sheet').scrollTop=0
}
for(const modal of [film,details]){
  modal.querySelector('[data-close]').onclick=()=>modal.close()
  modal.addEventListener('click',e=>{if(e.target===modal) modal.close()})
  modal.addEventListener('close',()=>{
    movie.pause()
    syncSound()
    invalidate()
  })
}
const fsButton=byId('fullscreen')
if(!document.fullscreenEnabled) fsButton.hidden=true
fsButton.onclick=async()=>{
  try {
    if(document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {fsButton.hidden=true}
}
document.addEventListener('fullscreenchange',()=>{
  const full=!!document.fullscreenElement
  fsButton.querySelector('use').setAttribute('href',full?'#shrink':'#expand')
  fsButton.title=full?'Exit fullscreen':'Enter fullscreen'
  fsButton.setAttribute('aria-label',fsButton.title)
})

resize()
updateMode()
boot()
