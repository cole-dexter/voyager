import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AU,C,LY,EARTH,MOON,PROXIMA,GALAXY,UNIVERSE,FILM_DATE,landmarks,
  spanAt,progressAt,voyager,lightTime,formatSpan,LAST
} from '../dist/app/scales.js'
import {geoPoint,rulerGeometry,relativeSpan} from '../dist/app/measure.js'
import {samples} from '../dist/app/horizons.js'

const stops=landmarks(FILM_DATE)
const ratio=(a,b,tol=1e-10)=>assert.ok(Math.abs(a/b-1)<tol,a+' versus '+b)

test('Astronomical units and editorial rounding',()=>{
  assert.equal(AU,149597870.7)
  assert.equal(C,299792.458)
  ratio(LY,9460730472580.8,1e-15)
  assert.equal(Math.round(MOON/EARTH),30)
  assert.equal(lightTime(MOON/C),'1.28 s')
  assert.equal(lightTime(AU/C),'8 min 19 s')
  assert.equal(formatSpan(EARTH),'12,742 km')
  assert.equal(formatSpan(MOON),'384,400 km')
  assert.equal(formatSpan(AU),'149.6 million km')
  assert.equal(formatSpan(UNIVERSE),'93 billion ly')
})

test('Interpolated range at an independent Horizons epoch matches the film',()=>{
  const v=voyager(FILM_DATE)
  // Direct -31 from 500@399 for 2026-12-15 00:00 UTC, quantity 20/21.
  assert.ok(Math.abs(v.km-173.440130248864*AU)<50)
  assert.ok(Math.abs(v.lightSeconds-1442.45757839*60)<.001)
  assert.equal(stops[3].metric,'25.95')
  assert.equal(lightTime(v.lightSeconds),'24 h 02 min')
  assert.equal(Math.round(PROXIMA/v.km/10)*10,1550)
  assert.equal(Math.round(v.km/GALAXY*EARTH*1e5),35)
  assert.equal(Math.round(UNIVERSE/v.km/1e12),34)
  assert.equal(stops[3].km,v.km)
  assert.equal(stops.length,LAST+1)
})

test('Earth’s orbit makes the geocentric range non-monotone',()=>{
  const start = Date.UTC(2026,0,1)
  const daily=Array.from({length:365},(_,i)=>voyager(start+i*86400000).km)
  assert.ok(daily.some((x,i)=>x<daily[i-1]))
  assert.ok(daily.some((x,i)=>x>daily[i-1]))
})

test('No jumps at data knots and no unsupported extrapolation',()=>{
  const epoch=Date.UTC(2024,0,1)
  const end=Date.UTC(2040,0,1)
  for(let i=0;i<samples.length;i+=2){
    const time=epoch+i*2*86400000
    assert.equal(voyager(time).km,samples[i])
    assert.ok(Math.abs(voyager(time-1).km-voyager(time+1).km)<.1)
    if(time>epoch&&time<end){
      const speed=(voyager(time+1e3).km-voyager(time-1e3).km)/2
      assert.ok(Math.abs(speed-samples[i+1])<.001)
    }
  }
  assert.equal(voyager(0).date,epoch)
  assert.equal(voyager(end+9999).date,end)
  assert.equal(voyager(0).limited,true)
  assert.equal(voyager(FILM_DATE).limited,false)
})

test('Each chapter lands on the correct span and has a reversible logarithmic zoom',()=>{
  assert.equal(spanAt(stops,-23),EARTH)
  assert.equal(spanAt(stops,27),UNIVERSE)
  for(let i=0;i<=LAST;i++){
    ratio(spanAt(stops,i),stops[i].km)
    assert.equal(progressAt(stops,stops[i].km),i)
    if(i<LAST) ratio(spanAt(stops,i+.5),Math.sqrt(stops[i].km*stops[i+1].km))
  }
  let last=0
  for(let i=0;i<=8000;i++){
    const p=i/1000,km=spanAt(stops,p)
    assert.ok(km>last)
    assert.ok(Math.abs(progressAt(stops,km)-p)<1e-10)
    last=km
  }
})

test('At every zoom the ruler length has a real, linear physical scale',()=>{
  for(const [w,h] of [[1440,900],[390,844],[1920,1080],[640,360],[3440,1440],[320,568]]){
    for(let i=0;i<=800;i++){
      const progress=i/100
      const g=rulerGeometry(w,h,progress,stops)
      assert.ok(0<g.left&&g.left<=g.earth&&g.earth<g.right&&g.right<w)
      ratio((g.right-g.left)/g.scale,g.span)
      assert.ok(g.baseline>g.y&&g.baseline<h)
    }
    for(const i of [1,2,3,4,6]){
      const g=rulerGeometry(w,h,i,stops)
      ratio(g.earth+stops[i].km*g.scale,g.right)
    }
    for(const i of [0,7,8]) ratio(rulerGeometry(w,h,i,stops).earth,w/2)
    assert.ok(rulerGeometry(w,h,5,stops).scale*stops[3].km<1)
    assert.equal(relativeSpan(UNIVERSE,stops[3].km),'33.9 trillion × the distance from Earth to Voyager 1')
  }
})

test('Launch marker is on the visible part of a unit sphere and moves behind it',()=>{
  const pos=geoPoint(-80.58,28.58,-.236,.34,.13)
  ratio(Math.hypot(...pos),1)
  assert.ok(pos[2]>.96)
  assert.ok(geoPoint(-80.58,28.58,-.236+.5,.34,.13)[2]<0)
})
