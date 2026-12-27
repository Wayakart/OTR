import {build} from 'esbuild'
import fs from 'node:fs'
await build({entryPoints:['client.mjs'],bundle:true,minify:true,outfile:'public/app.js',inject:['buffer.mjs'],define:{'process.env.NODE_ENV':'"production"','global':'globalThis'}})
const files=['README.md','LICENSE','SECURITY.md','protocol.mjs','cluster.mjs','archive.mjs','payment.mjs','media.mjs','media-store.mjs','editor-media.mjs','pump.mjs','chain.mjs','store.mjs','voting-store.mjs','replay.mjs','indexer.mjs','devnet-test.mjs','client.mjs','api/registry.js','api/settle.js','public/index.html','public/style.css','build.mjs','buffer.mjs','vercel.json','package.json','test.mjs']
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
  await p.click('#callout',{timeout:3000}); await p.getByText('Call out the takeover',{exact:true}).waitFor({timeout:3000});await p.click('.close')
  if(!await p.getByText('Post on Fomo').isDisabled())throw Error('Fomo must stay disabled')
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
 }finally{await browser.close()}
}
