/**
 * Offline browser regression checks. Only checked-in files are served by the
 * route handler, and all assets are isolated from the network.
 */
import {createRequire} from 'node:module'
import {existsSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const site=fileURLToPath(new URL('../dist/',import.meta.url))
const executablePath=process.env.CHROMIUM || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined)
const browser=await chromium.launch({executablePath,headless:true,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist','--disable-dev-shm-usage']})
const folder='.render/screens'
mkdirSync(folder,{recursive:true})
const errors=[]
async function open(width,height,{fallback=false,motion=false,hash='',phone=false}={}) {
  const page=await browser.newPage({viewport:{width,height},reducedMotion:motion?'no-preference':'reduce',
    hasTouch:phone,isMobile:phone,deviceScaleFactor:1})
  if(fallback) await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(kind,...args){
      if(kind==='webgl2') return null
      return get.call(this,kind,...args)
    }
  })
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('console',m=>{if(['warning','error'].includes(m.type())&&!m.text().includes('GPU stall'))console.log(m.text().slice(0,200))})
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.hostname!=='app.invalid') return route.abort()
    const file=path.join(site,url.pathname==='/'?'index.html':decodeURIComponent(url.pathname))
    if(!file.startsWith(site)||!existsSync(file)){
      errors.push(url.pathname)
      return route.fulfill({status:404})
    }
    return route.fulfill({path:file})
  })
  await page.goto('https://app.invalid/'+hash)
  await page.waitForSelector(fallback?'#app.fallback':'#app.ready')
  await page.evaluate(()=>document.fonts.ready)
  return page
}
async function screen(page,name) {
  await page.evaluate(async()=>{
    await Promise.all([...document.querySelectorAll('#posters img')].map(el=>el.decode()))
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  })
  const problems=await page.evaluate(()=>{
    const rect=key=>document.querySelector(key).getBoundingClientRect()
    const nodes=['#title','#watch','#mode','#guide','.ruler','#probe-tag','#in','#out','#sound','#distance','#copy','#home']
    const error=[]
    for(const sel of nodes) {
      const b=rect(sel)
      if(b.width&&(b.bottom>innerHeight+.2||b.left<-.1||b.top<0||b.right>innerWidth+.1))error.push(sel+' offscreen')
    }
    for(const [a,b] of [['#watch','#guide'],['#watch','.ruler'],['#home','#mode'],['#probe-tag','#mode'],['#probe-tag','#in'],['#title','#probe-tag']]) {
      const x=rect(a),y=rect(b)
      if(x.height&&y.height&&x.top<y.bottom&&y.top<x.bottom&&x.left<y.right&&y.left<x.right) error.push(a+' overlaps '+b)
    }
    return error
  })
  if(problems.length) errors.push(name+': '+problems.join(', '))
  await page.screenshot({path:folder+'/'+name+'.jpg',type:'jpeg',quality:94,animations:'disabled'})
  console.log('Captured',name,problems.join(', '))
}

async function inspect(page,tests,name) {
  for(const i of tests) {
    await page.locator('.stop-button').nth(i).evaluate(b=>b.click())
    await page.waitForSelector('.stop-button:nth-child('+(i+1)+')[aria-current=true]')
    await screen(page,name+i)
  }
}
try {
  const actions=process.argv.slice(2)
  if(!actions.length||actions.includes('desktop')){
    const app=await open(1440,900)
    await screen(app,'earth')
    await inspect(app,[3,4,5,7,8],'wide')
    await app.locator('#mode').click()
    await inspect(app,[0,1,2,3,4,5,6,7,8],'ruler')
    await app.close()
  }
  if(!actions.length||actions.includes('small')){
    const app=await open(390,844,{phone:true,fallback:true})
    for(const [width,height] of [[390,844],[360,640],[430,932],[768,1024],[1024,768],[720,380],[1280,720],[1920,1080]]) {
      await app.setViewportSize({width,height})
      await inspect(app,[0,3,8],width+'-')
    }
    await app.close()
  }
} finally {await browser.close()}
assert.equal(errors.length,0,errors.join('\n'))
