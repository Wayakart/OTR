import {createHash} from 'node:crypto'
import {manifest} from './protocol.mjs'
import {build} from 'esbuild'
import fs from 'node:fs'
import sharp from 'sharp'
for(const [size,name] of [[32,'favicon'],[180,'apple-touch-icon']]){
 await sharp('public/favicon.svg',{density:432}).resize(size,size).png().toFile('public/'+name+'.png')
}
await build({entryPoints:['client.mjs'],bundle:true,minify:true,outfile:'public/app.js',inject:['buffer.mjs'],define:{'process.env.NODE_ENV':'"production"','global':'globalThis'}})
import {sources as files} from './sources.mjs'
// A new bundle gets its own URL even if the previous script is cached.
if(process.env.VERCEL){
 const hash=createHash('sha256').update(fs.readFileSync('public/app.js')).digest('hex').slice(0,20)
 const script='app.js.'+hash+'.js'
 fs.copyFileSync('public/app.js','public/'+script)
 const html=fs.readFileSync('public/index.html','utf8').replace(/src="\/app\.js(?:\.[a-f0-9]+\.js)?"/,'src="/'+script+'"')
 if(!html.includes('src="/'+script+'"'))throw Error('Missing versioned bundle')
 fs.writeFileSync('public/index.html',html)
}
fs.mkdirSync('public/source',{recursive:true})
for(const f of files)fs.copyFileSync(f,'public/source/'+f.replace('/','-')+'.txt')
// Render the public walkthrough from the same browser bundle, without any wallets.
if(process.platform==='linux'){
 const {chromium}=await import('playwright-core')
 const {default:runtime}=await import('@sparticuz/chromium')
 const browser=await chromium.launch({args:runtime.args,executablePath:await runtime.executablePath(),headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1400,height:840}})
 await p.route('**/*',r=>{const {pathname:path,searchParams}=new URL(r.request().url());return path.startsWith('/api')?r.fulfill({json:r.request().url().includes('config=1')?{network:searchParams.get('network')||'mainnet',mainnetEnabled:true,turnstile:"test-key"}:r.request().url().includes('capacity=1')?{used:0,limit:5}:[]}):r.fulfill({path:'public'+(path==='/'?'/index.html':path)})})
 await p.goto('https://localhost/')
 for(const k of ['home','demo','methods','nine','ten','api','source','registry']){
 if(['nine','ten'].includes(k))await p.click('#plus',{timeout:3000})
 else await p.goto('https://localhost/#'+k)
 await p.waitForTimeout(550)
 if(k==='methods'){
  await p.getByText('Pump callouts coming soon',{exact:true}).waitFor({timeout:3000})
  if(await p.locator('#callout,.method.pump').count()||await p.getByText(/Fomo thesis|Post on Fomo|Copy callout/).count())throw Error('Unexpected social voting controls')
 }
 if(!await p.locator('main h1,main h2').count()||await p.locator('dialog[open]').count())throw Error('Page failed '+k)
 if(k==='ten'&&!await p.getByText('Quorum reached.',{exact:true}).count())throw Error('Demo did not advance')
 if(k==='ten'){
  await p.click('#choose')
  await p.getByText('Profile approved.',{exact:true}).waitFor({timeout:3000})
  await p.click('#bundle')
  await p.getByText('11 linked wallets, one vote.',{exact:true}).waitFor({timeout:3000})
  await p.click('#choose');await p.click('#plus');await p.click('#plus')
 }
 const jpg=await p.screenshot({type:'jpeg',quality:92})
 fs.writeFileSync('public/'+k+'.jpg',jpg)
 fs.writeFileSync('public/source/'+k+'.txt',jpg.toString('base64'))
 }
 for(const name of ['devnet','mainnet']){
  const req=p.waitForRequest(r=>r.url().includes('capacity=1'),{timeout:6000})
  await p.click('#swap',{timeout:3000})
  await p.locator('.netbar.'+name).waitFor({timeout:4000})
  if(new URL((await req).url()).searchParams.get('network')!==name)throw Error('Wrong registry after switching')
 }
 // Exercise the real editor and two injected test providers without signing.
 p.setDefaultTimeout(4500)
 await p.evaluate(()=>{
  const provider=key=>({
   publicKey:null,events:{},
   on(k,f){this.events[k]=f},
   removeListener(k,f){if(this.events[k]===f)delete this.events[k]},
   async connect(){this.publicKey={toBase58:()=>key};return {publicKey:this.publicKey}},
   async disconnect(){this.publicKey=null;this.events.disconnect?.()}
  })
  window.phantom={solana:{...provider('So11111111111111111111111111111111111111112'),isPhantom:true}}
  window.solana=window.solflare=provider('So11111111111111111111111111111111111111112')
 })
 await p.click('#connect')
 if(await p.getByRole('button',{name:/Solflare|Browser wallet/}).count())throw Error('Unexpected provider')
 await p.getByRole('button',{name:'Phantom',exact:true}).click()
 await p.getByText('So11…1112',{exact:true}).waitFor()
 await p.evaluate(()=>{window.phantom.solana.publicKey={toBase58:()=>'11111111111111111111111111111111'}})
 await p.evaluate(()=>window.phantom.solana.events.accountChanged({toBase58:()=> '11111111111111111111111111111111'}))
 await p.getByText('1111…1111',{exact:true}).waitFor()
 await p.click('#connect')
 await p.getByRole('button',{name:'Disconnect'}).click()
 await p.getByText('Connect Wallet',{exact:true}).waitFor()
 await p.click('#connect')
 await p.getByRole('button',{name:'Phantom',exact:true}).click()
 await p.getByText('So11…1112',{exact:true}).waitFor()
 await p.goto('https://localhost/?network=mainnet#new/So11111111111111111111111111111111111111112')
 let prepares=0,checks=0,grant,submittedProfile,attempts=0,finish=false
 await p.route('https://challenges.cloudflare.com/**',r=>r.fulfill({contentType:'application/javascript',body:"window.turnstile={render:(target,o)=>{if(o.sitekey==='test-key'&&o.action==='proposal')o.callback('test-token');return 1},remove(){}}"}))
 await p.route('**/api/registry**',async r=>{
  if(r.request().method()!=='POST')return r.fallback()
  const b=r.request().postDataJSON()
  if(b.action==='challenge'){
   checks++
   if(b.token!=='test-token'||b.purpose!=='proposal')throw Error('Unexpected verification')
   grant={id:b.id,account:b.account,proof:'test-proof-'+checks}
   return r.fulfill({json:{proof:grant.proof}})
  }
  if(b.action!=='prepare'){
   if(b.tx!=='mock-signed-receipt')throw Error('Receipt changed')
   if(++attempts===1)return r.fulfill({status:409,json:{error:'Waiting for finality'}})
   if(!finish)return r.fulfill({status:503,json:{error:'Temporary storage outage'}})
   return r.fulfill({json:{ok:true,id:grant.id}})
  }
  submittedProfile=b.profile
  prepares++
  const id=createHash('sha256').update(JSON.stringify(b.profile)).digest('hex')
  if(grant?.id!==id||grant.account!==b.account||grant.proof!==b.proof)throw Error('Missing bound verification')
  if(prepares===1)return r.fulfill({status:400,json:{error:'Verification required. Please retry the browser check.'}})
  return r.fulfill({json:{id,network:'mainnet',fee:5000,payment:null,blockhash:'11111111111111111111111111111111'}})
 })
 await p.evaluate(()=>{window.phantom.solana.signAndSendTransaction=async()=>({signature:'mock-signed-receipt'})})
 await p.fill('#name','QA')
 await p.fill('#website','bad link')
 await p.fill('#social','example.org')
 await p.setInputFiles('#icon','public/home.jpg')
 await p.click('#review')
 await p.locator('#website[aria-invalid=true]').waitFor()
 if(await p.locator('[aria-invalid=true]').count()!==3||await p.locator('dialog[open]').count())throw Error('Expected three inline errors')
 await p.fill('#description','Test profile')
 await p.fill('#website','example.org')
 await p.fill('#social','@example')
 await p.click('#review')
 await p.locator('#fee[role=alert]').waitFor()
 if(await p.locator('#sendMemo').count()||!await p.locator('#pop img').count())throw Error('Verification did not preserve review')
 await p.click('#retryReview')
 await p.getByRole('button',{name:'Submit CTO',exact:true}).waitFor()
 const review=await p.locator('#pop').innerText()
 if(!review.includes('https://example.org/')||!review.includes('https://x.com/example')||!await p.locator('#pop img').count())throw Error('Incomplete corrected proposal')
 if(!review.includes('Estimated total')||review.includes('Check fee')||prepares!==2||checks!==2)throw Error('Unexpected submission flow')
 await p.click('#sendMemo')
 await p.getByText('Waiting for Solana to confirm your transaction…').waitFor()
 if(await p.locator('#retry,#review,#resume,#sendMemo,dialog[open]').count()||!await p.locator('#receipt progress').isVisible())throw Error('Premature retry or repeat payment')
 await p.locator('dialog[open] #retry').waitFor()
 if(!await p.getByText('Temporary storage outage',{exact:true}).count())throw Error('Missing error message')
 await p.click('dialog[open] .close')
 await p.click('#showIssue')
 await p.click('#retry')
 await p.locator('dialog[open] #retry').waitFor()
 if(attempts!==3)throw Error('Retry did not reuse the receipt')
 await p.reload()
 await p.getByRole('button',{name:'Resume without signing'}).waitFor()
 if(await p.locator('#review').count()||prepares!==2||checks!==2)throw Error('Receipt did not replace form')
 await p.click('#resume')
 await p.locator('dialog[open] #retry').waitFor()
 finish=true
 await p.route('**/api/registry?id='+grant.id+'*',r=>r.fulfill({json:{id:grant.id,network:'mainnet',profile:submittedProfile,mint:submittedProfile.mint,status:'submitted',at:Date.now(),expires:Date.now()+3600000,verified:0,signatures:0,flags:0,clusters:[],eligibility:[]}}))
 await p.click('#retry')
 await p.waitForURL(url=>url.hash==='#claim/'+grant.id)
 await p.getByRole('heading',{name:'QA',exact:true}).waitFor()
 if(await p.locator('dialog[open],#retry,#resume').count()||prepares!==2)throw Error('Retry controls after success')
 console.log('Verification retry, Submit CTO, progress only, failure popup and receipt recovery passed')
 await p.setViewportSize({width:375,height:780})
 if(await p.evaluate(()=>document.querySelector('header').scrollWidth>innerWidth))throw Error('Mobile wallet overflow')
 console.log('Wallet, inline validation, artwork retention and mobile header passed')
 const samples=Array.from({length:5},(_,i)=>({id:String(i).repeat(64),mint:'So11111111111111111111111111111111111111112',status:'submitted',at:Date.now(),expires:Date.now()+3600000,verified:2,signatures:3,name:'Test '+i,description:'A community proposal',icon:true,header:true}))
 await p.route('**/api/registry?cards=*',r=>r.fulfill({json:samples}))
 await p.route('**/api/registry?id=*',r=>r.fulfill({path:'public/home.jpg'}))
 await p.goto('https://localhost/?network=mainnet#home')
 await p.locator('.live-scroll .proposal-card').first().waitFor()
 if(!await p.evaluate(()=>{const el=document.querySelector('.live-scroll');return el.children.length===5&&el.scrollWidth>el.clientWidth&&document.querySelector('.live-section').nextElementSibling.id==='progress'}))throw Error('Live card strip missing')
 await p.goto('https://localhost/?network=mainnet#registry')
 await p.locator('#list .card-art img').first().waitFor()
 if(await p.locator('#list .proposal-card').count()!==5)throw Error('Recent cards missing')
 if(await p.evaluate(()=>document.body.scrollWidth>innerWidth))throw Error('Mobile proposal overflow')
 console.log('Mobile card scrolling, roadmap placement and recent banners passed')
 const profile=manifest({mint:samples[0].mint,name:'Holding test',description:'QA',website:'https://example.org/',round:'e'.repeat(32)})
 const revision=createHash('sha256').update(JSON.stringify(profile)).digest('hex')
 await p.route('**/api/registry?id='+revision+'*',r=>r.fulfill({json:{...samples[0],id:revision,profile,network:'mainnet',holdMs:300000,waiting:1,flags:0,reports:0,clusters:[],eligibility:[{account:profile.mint,action:'endorse',eligibleAt:Date.now()+240000}]}}))
 await p.goto('https://localhost/?network=mainnet#claim/'+revision)
 const clock=p.locator('[data-wait]')
 await clock.waitFor({timeout:5000})
 const start=await clock.innerText()
 await p.waitForFunction(t=>document.querySelector('[data-wait]')?.textContent!==t,start,{timeout:3500})
 if(!/^\d:\d\d$/.test(start)||!await p.getByText(/Pending eligibility/).count())throw Error('Eligibility countdown missing')
 await p.evaluate(address=>{window.phantom={solana:{isPhantom:true,connect:async()=>({publicKey:{toBase58:()=>address}})}}},profile.mint)
 await p.click('#connect')
 await p.getByRole('button',{name:'Phantom',exact:true}).click()
 await p.locator('#connect').filter({hasText:'So11'}).waitFor()
 await p.goto('https://localhost/?network=mainnet#registry')
 await p.locator('#mint').waitFor()
 await p.goto('https://localhost/?network=mainnet#claim/'+revision)
 await p.getByText('Your vote',{exact:true}).waitFor()
 console.log('Mobile pending eligibility countdown and own wallet passed')
 await p.goto('https://localhost/?network=mainnet#proposal')
 await p.getByText(/Approval requires 10 independent holders/).waitFor({timeout:3500})
 await p.getByText(/OTR cannot verify that each holder is a different person/).waitFor({timeout:3500})
 console.log('Independent holder wording passed')
 await p.click('header a[href="#vote"]')
 await p.locator('.live-scroll .proposal-card').first().waitFor()
 if(await p.locator('#plus').count())throw Error('Vote opened demo')
 await p.click('header a[href="#source"]')
 await p.locator('main a.item').first().waitFor()
 const paths=await p.locator('main a.item').evaluateAll(links=>links.map(a=>a.pathname))
 if(paths.length!==files.length||paths.some((url,i)=>!fs.readFileSync('public'+url).equals(fs.readFileSync(files[i]))))throw Error('Source page mismatch')
 console.log('Vote navigation and all '+paths.length+' source copies passed')
 }finally{await browser.close()}
}
