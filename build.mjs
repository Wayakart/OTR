import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import fs from 'node:fs'
await build({entryPoints:['client.mjs'],bundle:true,minify:true,outfile:'public/app.js',inject:['buffer.mjs'],define:{'process.env.NODE_ENV':'"production"','global':'globalThis'}})
const files=['README.md','LICENSE','SECURITY.md','protocol.mjs','cluster.mjs','archive.mjs','payment.mjs','media.mjs','media-store.mjs','editor-media.mjs','pump.mjs','chain.mjs','store.mjs','voting-store.mjs','replay.mjs','indexer.mjs','devnet-test.mjs','client.mjs','form.mjs','connect.mjs','api/registry.js','api/settle.js','public/index.html','public/style.css','build.mjs','buffer.mjs','vercel.json','package.json','test.mjs']
fs.mkdirSync('public/source',{recursive:true})
for(const f of files)fs.copyFileSync(f,'public/source/'+f.replace('/','-')+'.txt')
// Render the public walkthrough from the same browser bundle, without any wallets.
if(process.platform==='linux'){
 const {chromium}=await import('playwright-core')
 const {default:runtime}=await import('@sparticuz/chromium')
 const browser=await chromium.launch({args:runtime.args,executablePath:await runtime.executablePath(),headless:true})
 try{
 const p=await browser.newPage({viewport:{width:1400,height:840}})
 await p.route('**/*',r=>{const {pathname:path,searchParams}=new URL(r.request().url());return path.startsWith('/api')?r.fulfill({json:r.request().url().includes('config=1')?{network:searchParams.get('network')||'mainnet',mainnetEnabled:true}:r.request().url().includes('capacity=1')?{used:0,limit:5}:[]}):r.fulfill({path:'public'+(path==='/'?'/index.html':path)})})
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
  await p.getByText('11 wallets, one group.',{exact:true}).waitFor({timeout:3000})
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
  window.phantom={solana:provider('11111111111111111111111111111111')}
  window.solflare=provider('So11111111111111111111111111111111111111112')
 })
 await p.click('#connect')
 await p.getByRole('button',{name:'Solflare',exact:true}).click()
 await p.getByText('So11…1112',{exact:true}).waitFor()
 await p.evaluate(()=>window.solflare.events.accountChanged({toBase58:()=> '11111111111111111111111111111111'}))
 await p.getByText('1111…1111',{exact:true}).waitFor()
 await p.click('#connect')
 await p.getByRole('button',{name:'Disconnect'}).click()
 await p.getByText('Connect Wallet',{exact:true}).waitFor()
 await p.click('#connect')
 await p.getByRole('button',{name:'Phantom',exact:true}).click()
 await p.getByText('1111…1111',{exact:true}).waitFor()
 await p.goto('https://localhost/?network=mainnet#new/So11111111111111111111111111111111111111112')
 let prepares=0
 await p.route('**/api/registry**',async r=>{
  if(r.request().method()!=='POST')return r.fallback()
  const b=r.request().postDataJSON()
  if(b.action!=='prepare')return r.fulfill({status:503,json:{error:'Temporary storage outage'}})
  prepares++
  const id=createHash('sha256').update(JSON.stringify(b.profile)).digest('hex')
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
 await p.getByRole('button',{name:'Submit',exact:true}).waitFor()
 const review=await p.locator('#pop').innerText()
 if(!review.includes('https://example.org/')||!review.includes('https://x.com/example')||!await p.locator('#pop img').count())throw Error('Incomplete corrected proposal')
 if(!review.includes('Estimated total')||review.includes('Check fee')||prepares!==1)throw Error('Unexpected submission flow')
 await p.click('#sendMemo')
 await p.locator('#receipt [role=alert]').waitFor()
 if(!await p.locator('#review').isDisabled())throw Error('Repeat payment enabled')
 await p.reload()
 await p.getByRole('button',{name:'Resume without signing'}).waitFor()
 if(await p.locator('#review').count()||prepares!==1)throw Error('Receipt did not replace form')
 await p.click('#resume')
 await p.locator('#receipt [role=alert]').waitFor()
 console.log('Single submit and no-sign restored receipt passed')
 await p.setViewportSize({width:375,height:780})
 if(await p.evaluate(()=>document.querySelector('header').scrollWidth>innerWidth))throw Error('Mobile wallet overflow')
 console.log('Wallet, inline validation, artwork retention and mobile header passed')
 }finally{await browser.close()}
}
