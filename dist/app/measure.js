import {AU, EARTH, GALAXY, LY, MOON, PROXIMA, ANDROMEDA, UNIVERSE, WEB,
        clamp, formatSpan, spanAt, smooth, mix} from './scales.js'

const gold = '#ffc484', pale = '#e5eeff'
const tau=Math.PI*2

// Project a point on the rotating Earth back into screen space. This is the
// inverse of the surface texture transform in celestial.js.
export function geoPoint(longitude,latitude,spin,tilt,roll) {
  const lon=longitude*Math.PI/180-spin*tau
  const lat=latitude*Math.PI/180
  const ex=Math.cos(lat)*Math.sin(lon),ey=Math.sin(lat),ez=Math.cos(lat)*Math.cos(lon)
  const x=ex, y=ey*Math.cos(tilt)-ez*Math.sin(tilt)
  return [x*Math.cos(roll)+y*Math.sin(roll),-x*Math.sin(roll)+y*Math.cos(roll),
    ey*Math.sin(tilt)+ez*Math.cos(tilt)]
}

function dot(ctx,x,y,r,color) {
  ctx.fillStyle=color
  ctx.beginPath()
  ctx.arc(x,y,r,0,tau)
  ctx.fill()
}
function line(ctx,x,y,u,v) {
  ctx.moveTo(x,y)
  ctx.lineTo(u,v)
}
function text(ctx,msg,x,y,size=14,color=pale,align='center',font='Inter') {
  ctx.save()
  ctx.font=(font==='Inter'?'490 ':'400 ')+size+'px '+font+', sans-serif'
  ctx.textAlign=align
  ctx.textBaseline='middle'
  ctx.fillStyle=color
  ctx.shadowColor='#02040b'
  ctx.shadowBlur=7
  ctx.fillText(msg,x,y)
  ctx.restore()
}

export function launchArc(ctx, {w,h,frame,orbit,time,progress,pin,compact=false}) {
  const {x,y,r} = frame
  const visible = (1-smooth(.0,.21,progress))*smooth(-.34,-.1,progress)
  if(visible<.01) {pin.hidden=true;return}
  const small=w/h<.92
  const geo = geoPoint(-80.58,28.58,-.236+time*.00055+orbit[0]/tau,.34+orbit[1],.13)
  const ax=x+geo[0]*r,ay=y-geo[1]*r
  const bx=Math.min(x+r*(small?.81:.925),w-(small?55:129)),by=y-r*(small?.745:.705)
  const opacity=visible*smooth(.03,.25,geo[2])*(1-smooth(.66,1.,Math.abs(orbit[0])))*(1-smooth(.35,.7,Math.abs(orbit[1])))
  pin.hidden=opacity<.04
  if(pin.hidden) return
  pin.style.opacity=opacity
  pin.style.left=bx+'px'
  pin.style.top=by+'px'
  ctx.save()
  ctx.globalAlpha=opacity
  const cx=(ax+bx)/2-r*.018,cy=Math.min(ay,by)-r*.088
  const gradient=ctx.createLinearGradient(ax,ay,bx,by)
  gradient.addColorStop(0,'#ffa54aac')
  gradient.addColorStop(.55,'#ffc383e6')
  gradient.addColorStop(1,'#ffc38388')
  ctx.strokeStyle=gradient
  ctx.beginPath()
  ctx.moveTo(ax,ay)
  ctx.quadraticCurveTo(cx,cy,bx,by)
  ctx.lineWidth=1.1
  ctx.setLineDash([3.3,4.4])
  ctx.stroke()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.arc(ax,ay,6,0,tau)
  ctx.strokeStyle='#ffcd99bb'
  ctx.stroke()
  ctx.shadowBlur=9
  ctx.shadowColor='#ffc078'
  dot(ctx,ax,ay,2.8,'#ffdfa7')
  if(!compact){
    const p=(time*.193+.41)%1, q=1-p
    dot(ctx,ax*q*q+2*cx*p*q+bx*p*p,ay*q*q+2*cy*p*q+by*p*p,1.87,'#ffeacf')
  }
  ctx.restore()
}

export function factor(n) {
  const f = new Intl.NumberFormat('en-US', {maximumSignificantDigits:3})
  for (const [d,u] of [[1e12,'trillion'],[1e9,'billion'],[1e6,'million']]) {
    if(n>=d) return f.format(n/d)+' '+u
  }
  return f.format(n)
}
export function relativeSpan(km,voyager) {
  const n=km/voyager
  if(Math.abs(Math.log(n))<.001) return 'The distance from Earth to Voyager 1'
  if(n<1) return 'Voyager 1 is '+factor(1/n)+' ruler lengths from Earth'
  return factor(n)+' × the distance from Earth to Voyager 1'
}

// The ruler is linear in kilometers. Its placement adapts to the display and
// to the switch between radial distances and diameters, but its length always
// represents exactly the reported span.
export function rulerGeometry(w,h,progress,stops) {
  const span=spanAt(stops,progress)
  const compact=w/h<.92
  const y=h*(compact?.512:.535)
  const maxWidth=w*(compact?.73:.685)
  const disk = Math.max(1-smooth(.03,.76,progress),
    smooth(4.18,4.93,progress)*(1-smooth(5,5.82,progress)),
    smooth(6.25,7,progress))
  const width=mix(maxWidth, Math.min(h*.31,w*.67),disk)
  const left=(w-width)/2
  const galactic=smooth(4.12,4.95,progress)*(1-smooth(5,5.7,progress))
  const center=mix(0,.5,disk)+.26*galactic
  const earth=left+width*center
  const scale=width/span
  const baseline=y+Math.max(.112*h,.5*EARTH*scale+19,Math.min(.175*h,width*.55)*disk)
  return {span,scale,left,right:left+width,earth,y,baseline,width,compact,galactic,disk}
}

export function drawRuler(ctx,scene, {w,h,stops,progress,dpr,time}) {
  const g=rulerGeometry(w,h,progress,stops)
  const {scale,span,earth,y,left,right,width,baseline,compact}=g
  const voyager=stops[3].km
  const fontsize=compact?12.5:14
  const bodies=[
    {distance:0, label:'Earth',size:EARTH, id:0},
    {distance:MOON,label:'Moon',size:3475,id:1},
    {distance:AU,label:'Sun',size:1_392_700,id:2},
    {distance:3600*299792.458,label:'1 light-hour', ref:true},
    {distance:30.1*AU,label:'30.1 AU', ref:true},
    {distance:voyager,label:'Voyager 1',primary:true},
    {distance:LY,label:'1 light-year',ref:true},
    {distance:PROXIMA,label:compact?'Proxima':'Proxima Centauri',size:214_000,id:4},
    {distance:ANDROMEDA,label:'Andromeda',size:200_000*LY,id:6}
  ]
  const draw = (k,x,y,r,alpha) => {
    if (scene) scene.subject(k,{x:x*dpr,y:y*dpr,r:r*dpr,tilt:0,roll:0,alpha,flare:.55})
    else {
      ctx.save()
      ctx.globalAlpha=alpha
      const grad=ctx.createRadialGradient(x-r*.4,y-r*.45,0,x,y,r)
      grad.addColorStop(0,k===0?'#5793da':'#dbbf99')
      grad.addColorStop(1,'#081323')
      dot(ctx,x,y,r,grad)
      ctx.restore()
    }
  }
  const backdrop = (a,b,x,k,km,adjust=1) => {
    const alpha = smooth(a,b,progress)*(1-smooth(b+.03,b+.91,progress))
    if(alpha<.001) return
    draw(k,x,y,Math.min(km*scale*.5*adjust,h*1.5),alpha)
  }
  backdrop(4.43,5,w/2,5,GALAXY)
  backdrop(6.5,7,w/2,7,WEB)
  backdrop(7.42,8,w/2,8,UNIVERSE)
  ctx.save()
  ctx.strokeStyle='#c8d8f268'
  ctx.lineWidth=1
  ctx.beginPath()
  line(ctx,left,baseline,right,baseline)
  for(let i=0;i<=20;i++) {
    const x=left+width*i/20
    const l=(i===0||i===20)?10:(i%5?3.5:6)
    line(ctx,x,baseline-l,x,baseline+l)
  }
  ctx.stroke()
  text(ctx,formatSpan(span),w/2,baseline+(compact?23:28),compact?12:14,gold,'center','Plex')
  const length=voyager*scale
  if(length>1.8 && length<=width*1.25) {
    ctx.beginPath()
    ctx.strokeStyle='#ffb76c'
    line(ctx,earth,baseline,Math.min(right,earth+length),baseline)
    ctx.stroke()
  }
  const guide = (x,from,to,color) => {
    ctx.beginPath()
    ctx.strokeStyle=color
    ctx.setLineDash([2,4])
    line(ctx,x,from,x,to)
    ctx.stroke()
    ctx.setLineDash([])
  }
  // Once the entire distance shrinks below one screen pixel, a single
  // annotated point replaces both locations. It never changes their scale.
  const merged = length < 1
  const visible=[]
  for(const body of bodies) {
    const d=body.distance*scale
    const x=earth+d, r=(body.size??0)*scale*.5
    if(body.distance>0 && (x>right+.25 || d<1)) continue
    if(body.ref && (d<width*.08 || d>width*.94)) continue
    if (body.distance && d<9 && !body.primary) continue
    if(r>1.6) draw(body.id,x,y,r,1)
    visible.push({...body,x,r,d})
  }

  // A dimmed extension line and parallel guides keep the endpoint legible
  // even when the planets themselves have shrunk below a pixel.
  if(progress>.46 && progress<6.6){
    const start=earth+EARTH*scale/2
    const end=visible.at(-1)
    const final=end.x-end.r
    if(final>start+1) {
      ctx.save()
      ctx.beginPath()
      ctx.strokeStyle='#acbfd176'
      ctx.setLineDash([3,5])
      line(ctx,start,y,final,y)
      ctx.stroke()
      ctx.restore()
    }
    if(length<width*1.06 && length>4) {
      const signal=(time*.169)%1
      const px=earth+length*(1-signal)
      dot(ctx,px,y,2.1,gold)
    }
  }
  const occupied=[]
  const atGalaxy = progress>4.54 && progress<5.54
  for (const b of visible.sort((a,b)=>(b.primary?2:!b.distance?1:0)-(a.primary?2:!a.distance?1:0))) {
    const {x,r,d,ref,primary}=b
    if(ref && (visible.some(o=>o!==b && Math.abs(o.x-x)<50))) continue
    if(b.distance && !primary && (d<width*.052 || visible.some(o=>o.primary&&Math.abs(o.x-x)<20))) continue
    const color=primary?gold:ref?'#8897aa':pale
    let caption=b.label
    if(!b.distance && merged) caption='Earth + Voyager 1'
    if(!b.distance && atGalaxy) caption='Solar system'
    if (!b.distance && progress<.17) caption='Earth'
    if (!b.distance && progress>.04 && !merged || b.distance) guide(x,y+Math.max(4,r+4),baseline-4,primary?'#ffc082cc':'#c9daef66')
    if (r<1.65) {
      ctx.shadowBlur=12
      ctx.shadowColor=color
      dot(ctx,x,y,ref?1.8:primary?3.2:2.8,color)
      ctx.shadowBlur=0
      if(primary || (!b.distance&&merged)) {
        ctx.beginPath()
        ctx.strokeStyle=primary?'#ffc071b8':'#c9deffab'
        ctx.arc(x,y,7.5,0,tau)
        ctx.stroke()
      }
    }
    const textWidth=caption.length*fontsize*.59+14
    const tx=clamp(x,textWidth*.5+4,w-textWidth*.5-4)
    const crowded=occupied.some(o=>Math.abs(o.x-tx)<(o.w+textWidth)*.5)
    let ty=y-Math.max(32,r+19)
    if(!b.distance && merged) ty=y-Math.min(h*.115,Math.max(45,width*.3))
    if(crowded && (b.distance || ref)) continue
    if(crowded) ty=y+Math.max(33,r+18)
    if(!crowded) occupied.push({x:tx,w:textWidth})
    if(r<2 && !ref) {
      ctx.beginPath()
      ctx.strokeStyle=primary?'#ffbd797b':'#bed0e770'
      const sign=ty<y?-1:1
      line(ctx,x,y+sign*11,x,ty-sign*11)
      ctx.stroke()
    }
    if(!b.distance && (progress<.08 || merged && !atGalaxy)) ty=y
    if(!b.distance && merged) {
      ty=y-33
      ctx.fillStyle='#030915c9'
      ctx.beginPath()
      ctx.roundRect(tx-textWidth*.5,ty-13,textWidth,26,8)
      ctx.fill()
    }
    text(ctx,caption,tx,ty,ref?fontsize-1:fontsize,color)
  }
  ctx.restore()
  return {span,label:formatSpan(span),ratio:relativeSpan(span,voyager)}
}
