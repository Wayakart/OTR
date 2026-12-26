import {callout} from './pump.mjs'
import {PublicKey,Transaction,TransactionInstruction} from '@solana/web3.js'
import bs58 from 'bs58'
import {manifest,message} from './protocol.mjs'
const $=x=>document.querySelector(x),app=$('#app'),dlg=$('dialog')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const get=async(q='',data)=>{const r=await fetch('/api/registry'+q,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{});const j=await r.json();if(!r.ok)throw Error(j.error||'Registry unavailable');return j}
function alertBox(html){$('#pop').innerHTML=html;dlg.showModal()}
const btn=(s,id,cls='blue')=>'<button class="'+cls+'" id="'+id+'">'+s+'</button>'
function on(id,fn){const el=$('#'+id);el.onclick=async()=>{el.disabled=true;try{await fn()}catch(e){alertBox('<h3>Action paused</h3><p>'+esc(e.message)+'</p>')}finally{el.disabled=false}}}
const link=(href,title,cls='light')=>'<a class="btn '+cls+'" href="'+href+'">'+title+'</a>'
const page=(k,h,s)=>'<div class="narrow"><span class="label">'+k+'</span><h2>'+h+'</h2>'+s+'</div>'
const steps='<div class="band">'+[['01','Propose a profile','Add the links and artwork your community wants to maintain. One Solana memo records the proposal.'],['02','Rally holders','Endorse with a free wallet message. Holders can join after the first 15 minutes.'],['03','Check the evidence','Terminals see approved profiles only. A pending claim never replaces live links.']].map(([i,h,p])=>'<div><span class="label">/ '+i+'</span><h3>'+h+'</h3><p>'+p+'</p></div>').join('')+'</div>'
function poster(n){
 let a=''
 for(let i=0;i<10;i++){
 const x=9+i%5*88,y=13+Math.floor(i/5)*115,fill=i<n?(i===3||i===6?'#c4ff64':'#fffef3'):'#6579ff'
 a+='<g transform="translate('+x+' '+y+')" fill="'+fill+'"><path d="M15 6h44v8h8v42h-8v8H15v-8H7V14h8z M12 70h50v8h10v20H2V78h10z"/><g fill="#243fff"><path d="M21 28h7v10h-7zm25 0h7v10h-7z"/><path fill="none" stroke="#243fff" stroke-width="5" d="'+(i<n?'M25 44v5h23v-5':'M27 48h20')+'"/></g>'+(i%3===0?'<path d="M1 23h72V12H57V1H17v11H1z" fill="#101319"/>':i%3===1?'<path fill="#111" d="M10 25h55v6H54v10H42V31H31v10H17V31h-7z"/>':'')+'</g>'
 }
 return '<div class="poster"><div class="row"><span class="label" style="color:white">Community takeover</span><span class="tag">Demo</span></div><svg viewBox="0 0 445 236" role="img" aria-label="Ten pixel art holders">'+a+'</svg><div class="row"><strong>'+n+' / 10</strong><small>'+(n===10?'QUORUM REACHED':'HOLDERS BACKING')+'</small></div><div class="meter"><i style="width:'+n*10+'%"></i></div></div>'
}
const pumpIcon='<svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true"><g transform="rotate(43 16 16)"><rect x="8" y="1" width="16" height="30" rx="8" fill="#fff" stroke="#141a16" stroke-width="2"/><path d="M9 16h14v7a7 7 0 0 1-14 0z" fill="#5de896"/><path d="M8 16h16" stroke="#141a16" stroke-width="2"/></g></svg>'
function routes(code,example=false){
 return '<section class="routes"><div class="label">Choose how to back this profile</div><div class="method"><div class="row"><strong>Wallet message</strong><span class="tag">'+(example?'Demo':'Available')+'</span></div><p>Sign readable text with Phantom or Solflare. No token transfer or voting fee.</p>'+btn(example?'Add demo endorsement':'Endorse with wallet',example?'plus':'endorse')+'</div><div class="method pump"><div class="row"><strong>'+pumpIcon+'Pump.fun callout</strong><span class="tag">Social support</span></div><p>Copy the code, then paste it into a callout on the token’s Pump page. Rally other holders right where they trade.</p><div class="sample"><small>'+(example?'DEMO CODE':'PROFILE CODE')+'</small>'+esc(callout(code))+'</div>'+btn(example?'Try a callout':'Copy callout','callout','')+'<small>Public show of support. Only signed wallet endorsements count toward quorum.</small></div><div class="method"><div class="row"><strong>Fomo thesis</strong><span class="tag">Planned</span></div><p>Proposed support through a thesis attached to your position. One holder gets one vote across all routes.</p><button disabled>Post on Fomo</button></div></section>'
}
function wireCallout(id,mint,configured){
 on('callout',async()=>{
  const copy=callout(id)
  if(mint)await navigator.clipboard.writeText(copy)
  alertBox('<span class="label">Pump.fun / '+(mint?'Copied':'Demo')+'</span><h3>Call out the takeover</h3><div class="sample">'+esc(copy)+'</div><p>'+(mint?'Open the token, paste the text in your callout and post it from your own Pump account.':'On a real claim, you can copy this text and open the token on Pump. This example won’t post anything.')+'</p>'+(mint?'<a class="btn blue" target="_blank" rel="noopener noreferrer" href="https://pump.fun/coin/'+encodeURIComponent(mint)+'">Open token on Pump ↗</a>':'')+'<p>OTR never posts on your behalf. A callout does not sign a wallet vote.</p>'+(configured?btn('Check for this code','checkPump'):''))
  if(configured)on('checkPump',async()=>{
   const {state}=await get('?id='+id+'&pump=1')
   $('#checkPump').textContent=state==='seen'?'Code seen · not a vote':state==='unavailable'?'Check unavailable':'No match in recent posts'
  })
 })
}
const roadmap='<article id="progress"><span class="label">Pilot status / v0.3</span><h2>What works today?</h2><p>Try the demo without a wallet. Publishing a real claim creates a permanent mainnet memo and costs a network fee. Endorsements are free.</p>'+[
 ['Live','Proposals and holder messages','Submit a profile, sign support, switch your vote, withdraw or flag a proposal. The server checks a positive balance when you endorse.'],
 ['Manual','Independent holder review','Reviewers must document wallet grouping, pre-claim holdings and link safety in the public repository. Unreviewed signatures never activate a profile. Automated bundle analysis is still in development.'],
 ['Live','Pump.fun callout codes','Copy the proposal text and open the mint on Pump. Optional API lookup requires approved access. Social posts never change the wallet tally. Fomo support is planned.'],
 ['Opt-in','Arweave archive','Request a permanent copy of the submitted profile within Turbo’s free allowance. Check its receipt on the claim. Blob serves current votes, reports and cached profiles. Independent replay from memos is still planned.'],
 ['Pending','Wallet testing and security review','The pilot has automated tests. Mainnet wallet testing and independent security review remain open. Never sign a transfer or share a private key.'],
 ['Planned','Creator updates and community administration','Creator history, optional multi-admin approvals and automated review of rival claims are future work. Fee recipients have no special control.']
 ].map(([a,b,c])=>'<details><summary><span class="tag">'+a+'</span>'+b+'</summary><p>'+c+'</p></details>').join('')+'</article>'
const rally='<article><span class="label">For everyone who stayed</span><h2>Rally holders on Pump.</h2><p>Every proposal has its own callout code. Share it where you trade, then get holders to sign. Ask your trading terminal to show community-backed profiles.</p><div class="actions">'+link('#methods','Try the callout ↗','blue')+link('#proposal','How review works')+'</div></article>'
function home(){app.innerHTML='<div class="hero"><div><span class="label">✳ &nbsp; Open Token Registry / Solana</span><h1>Community<br><b>backed.</b></h1><p>Give holders a say in which links represent their token. An open proposal for Solana communities, with zero listing fees.</p><div class="actions">'+link('#registry','Explore registry ↗','blue')+link('#demo','Try a takeover')+'</div><small>v0.3 · Public pilot · Manual review</small></div><a href="#demo">'+poster(8)+'</a></div>'+steps+rally+roadmap}
function demo(n=8,methods=false){
 app.innerHTML='<div class="grid"><div><span class="label">Interactive example / $PIXEL</span><h2>'+(n===10?'Quorum reached.':'Back a takeover.')+'</h2><p>'+(n===10?'The final challenge window is open. If evidence checks pass, terminals can display the approved profile.':'The original developer left. Holders want to replace the outdated links. Help them reach ten independent endorsements.')+'</p><div class="actions">'+btn(n===10?'Restart demo':'Choose endorsement','choose')+link('#registry','Real registry')+'</div><small>Simulation only · No wallet or transaction</small></div>'+poster(n)+'</div><div id="choices">'+(n===10?'':routes('PIXEL01',true))+'</div>'+steps
 on('choose',()=>n===10?demo(8):$('#choices').scrollIntoView())
 if(n<10)wireCallout('PIXEL01')
 if(n<10)on('plus',()=>{demo(n+1);scrollTo(0,0)})
 if(methods)$('#choices').scrollIntoView()
}
function row(r){return '<a class="item" href="#claim/'+r.id+'"><div class="row"><span class="tag">'+esc(r.status)+'</span><small>'+r.signatures+' signatures · '+r.verified+' reviewed ↗</small></div><p>'+esc(r.mint)+'</p><small>'+new Date(r.at).toLocaleString()+' · '+r.id.slice(0,12)+'</small></a>'}
async function registry(m=''){
 app.innerHTML=page('Solana / Mainnet','Token registry','<p>Look up a mint or start a community takeover. Submissions stay separate from the approved feed.</p><input aria-label="Solana mint" placeholder="Paste a Solana mint address" id="mint"><div class="actions">'+btn('Look up mint','lookup')+link('#demo','Try a demo')+'</div><div id="list">Loading submissions…</div>')
 $('#mint').value=m
 on('lookup',()=>{const v=new PublicKey($('#mint').value.trim()).toBase58();location.hash='registry/'+v})
 $('#mint').onkeydown=e=>{if(e.key==='Enter')$('#lookup').click()}
 const list=$('#list')
 const rows=await get(m?'?mint='+encodeURIComponent(m):'')
 list.innerHTML=(m?link('#new/'+encodeURIComponent(m),'Propose a profile ↗','blue'):'')+'<h3>'+(m?'Matching proposals':'Recent proposals')+'</h3>'+(rows.map(row).join('')||'<p>No submissions yet. Try the interactive example or look up a mint.</p>')
 if(m){try{const info=await get('?check='+encodeURIComponent(m));list.insertAdjacentHTML('afterbegin','<p>Mint confirmed · '+esc(info.metadata)+' · '+info.decimals+' decimals</p>')}catch(e){list.insertAdjacentHTML('afterbegin','<p>'+esc(e.message)+'</p>')}}
}
async function wallet(){
 const w=window.phantom?.solana||window.solflare||window.solana
 if(!w)throw Error('Open in a supported Phantom or Solflare browser. Never share your seed phrase.')
 const account=(await w.connect())?.publicKey||w.publicKey
 return [w,account.toBase58()]
}
async function imageData(id){
 const f=$('#'+id).files[0];if(!f)return ''
 if(f.size>5000000||!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error('Select PNG, JPEG or WebP under 5 MB')
 const a=await createImageBitmap(f),c=document.createElement('canvas')
 c.height=id==='icon'?256:320;c.width=id==='icon'?256:960
 const k=Math.max(c.width/a.width,c.height/a.height)
 c.getContext('2d').drawImage(a,(c.width-a.width*k)/2,(c.height-a.height*k)/2,a.width*k,a.height*k)
 let data
 for(const quality of [.8,.65,.5,.35,.2]){
  data=c.toDataURL('image/webp',quality)
  if(data.length<(id==='icon'?27000:70000))break
 }
 return data
}
const digest=async p=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(p)))),i=>i.toString(16).padStart(2,'0')).join('')
function editor(mint){
 new PublicKey(mint)
 app.innerHTML=page('New proposal','Start a takeover','<small>'+esc(mint)+'</small><p>Publish a public proposal. One Solana memo records a fingerprint of your profile. The registry serves the artwork and signed evidence.</p>'+[['name','Community name'],['description','Description'],['website','Website · HTTPS'],['social','X profile or community · HTTPS'],['icon','Logo · square'],['header','Banner · 3:1']].map(([i,l])=>'<label>'+l+(i==='description'?'<textarea id="description" maxlength="360"></textarea>':'<input id="'+i+'" '+(['icon','header'].includes(i)?'type="file" accept="image/jpeg,image/png,image/webp"':'')+'>')+'</label>').join('')+ '<label class="archive"><input id="mirror" type="checkbox"> Also request permanent public storage on Arweave</label><p>Free allowance only. Once uploaded, the artwork, description and links cannot be deleted. If storage is unavailable, your proposal stays in the registry.</p>'+btn('Review proposal','review')+'<div id="receipt"></div>')
 on('review',async()=>{
 const profile=manifest({mint,...Object.fromEntries(['name','description','website','social'].map(k=>[k,$('#'+k).value])),icon:await imageData('icon'),header:await imageData('header')})
 const id=await digest(profile),mirror=$('#mirror').checked
 if(mirror&&new TextEncoder().encode(JSON.stringify(profile)).length>100000)throw Error('Reduce image size to fit the free archive allowance.')
 alertBox('<h3>'+esc(profile.name)+'</h3><p>'+esc(profile.description)+'</p><small>'+esc(profile.website)+'<br>'+esc(profile.social)+'<br>SHA256 '+id+'</small><p>One public memo on mainnet. '+(mirror?'Permanent Arweave copy requested.':'Registry copy only.')+' Network fee only. Reject any transfer, delegation or additional instruction. The memo is permanent.</p>'+btn('Connect and publish','publish'))
 on('publish',async()=>{
 const [w,account]=await wallet(),payload={profile,account,mirror}
 const {blockhash,id:server}=await get('',{...payload,action:'prepare'})
 if(server!==id)throw Error('Manifest mismatch')
 const tx=new Transaction({feePayer:new PublicKey(account),recentBlockhash:blockhash}).add(new TransactionInstruction({keys:[],programId:new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),data:Buffer.from('OTR:1:CLAIM:'+mint+':'+id+(mirror?':AR':''))}))
 const result=await w.signAndSendTransaction(tx)
 const sig=result.signature||result
 dlg.close()
 const rec=$('#receipt')
 rec.innerHTML='<p>Waiting for finality. Keep this tab open.</p><small>'+esc(sig)+'</small>'+btn('Retry indexing without signing','retry')
 on('retry',async()=>{
 for(let i=0;i<24;i++){
 try{await get('',{...payload,action:'publish',tx:sig});location.hash='claim/'+id;return}catch(e){if(e.message!=='Waiting for finality')throw e}
 await new Promise(r=>setTimeout(r,2500))
 }
 throw Error('Still waiting. Retry indexing without signing.')
 })
 $('#retry').click()
 })
 })
}
async function claim(id){
 const r=await get('?id='+encodeURIComponent(id)),p=manifest(r.profile)
 if(await digest(p)!==id)throw Error('Proposal hash mismatch')
 app.innerHTML=page('Untrusted submission / '+esc(r.status),esc(p.name),'<small>'+esc(p.mint)+'</small><div class="box">'+(p.header?'<img alt="Submitted banner" src="'+p.header+'">':'')+(p.icon?'<img alt="Submitted logo" width="72" src="'+p.icon+'">':'')+'<p>'+esc(p.description)+'</p><small>Proposed destinations · Treat as untrusted<br>'+esc(p.website)+'<br>'+esc(p.social)+'</small></div><div class="num">'+r.verified+' / 10</div><p>Reviewed groups · '+r.signatures+' raw endorsements · '+r.prior+' prior groups · '+r.flags+' flags</p>'+routes(id)+'<div class="actions">'+['withdraw','flag','share'].map(i=>btn(i[0].toUpperCase()+i.slice(1),i,i==='endorse'?'blue':'light')).join('')+'</div><p>Signed actions are public, including your wallet. No transaction for votes or reports. Flags request review.</p><div class="actions">'+link('/api/registry?id='+id,'Evidence ↗')+link('#registry/'+p.mint,'Compare proposals')+'</div>')
 wireCallout(id,p.mint,r.pumpConfigured)
 const ar=r.archive||{state:'off'}
 const proof=ar.state==='accepted'?'<a class="text" rel="noreferrer" href="https://arweave.net/'+esc(ar.id)+'">View archived manifest ↗</a> · Turbo accepted, settlement pending':({off:'No Arweave copy requested',requested:'Receipt pending or unavailable',quota:'Free tier unavailable · registry copy only',unconfirmed:'Archive unconfirmed · registry copy retained'}[ar.state])
 $('#share').closest('.actions').insertAdjacentHTML('afterend','<p>'+proof+'</p><a class="text" href="https://explorer.solana.com/tx/'+esc(r.tx)+'">Inspect signed Solana memo ↗</a>')
 on('share',async()=>{await navigator.clipboard.writeText(location.href);$('#share').textContent='Copied'})
 for(const action of ['endorse','withdraw','flag'])on(action,async()=>{
 const [w,account]=await wallet()
 const e={account,action,id,mint:p.mint,time:Date.now(),domain:location.host}
 const signed=await w.signMessage(new TextEncoder().encode(message(e)),'utf8')
 await get('',{...e,signature:bs58.encode(signed.signature||signed)})
 await claim(id)
 })
}
function route(){
 dlg.close();scrollTo(0,0)
 const [k,v]=location.hash.slice(1).split('/')
 app.innerHTML='<p>Reading registry…</p>'
 Promise.resolve().then(()=>{
 if(k==='registry')return registry(v)
 if(k==='new')return editor(v)
 if(k==='claim')return claim(v)
 if(k==='demo')return demo()
 if(k==='methods')return demo(8,true)
 if(k==='proposal')return app.innerHTML=page('Public proposal / 01','Who speaks for a token?','<p>When the developer leaves, holders still need a way to update a broken website or point newcomers to the right community. OTR proposes a public record of support that any terminal can inspect.</p>'+steps+rally+'<article><h3>One wallet can speak through many addresses.</h3><p>That’s why ten raw signatures never trigger automatic publication. The pilot requires review of independent groups, prior holdings and link safety. Review records are public in the source. Decisions expire.</p><h3>Give holders time.</h3><p>Ten reviewed groups, including five that held before the claim. Wait at least 15 minutes from submission and five minutes from quorum. Late votes count. A credible contender with five groups triggers a dispute requiring an hour and a two-thirds lead.</p><h3>Ask your terminal to add OTR.</h3><p>Start with status alerts. Keep pending links hidden. Let the community test the rules before relying on them.</p><div class="actions">'+link('#api','See integration','blue')+link('#source','Read the code')+'</div></article>'+roadmap)
 if(k==='api')return app.innerHTML=page('Terminal integration','Read the registry.','<p>Public JSON, no API key. Poll the full snapshots. Remove previously cached profiles absent from a successful refresh. Failed requests are not empty snapshots.</p>'+['/token-profiles/latest/v1','/token-profiles/recent-updates/v1','/community-takeovers/latest/v1','/api/registry'].map(s=>'<a href="'+s+'"><pre>GET '+s+' ↗</pre></a>').join('')+'<p>The first three return the same approved pilot snapshot. The last returns status only. Filter out submitted claims. Never publish pending destinations. Images are WebP data URIs.</p><pre>GET /v1/solana/{mint}</pre>'+link('#source','Read the implementation'))
 if(k==='source')return app.innerHTML=page('Apache 2.0 / v0.3','Open by design.','<p>Review the rules, implementation and tests. This pilot has no automatic creator privileges or automated Sybil detection. <a class="text" href="https://github.com/Wayakart/OTR">View Wayakart/OTR on GitHub ↗</a></p>'+['README.md','SECURITY.md','protocol.mjs','archive.mjs','pump.mjs','reviews.json','api/registry.js','client.mjs','test.mjs','public/index.html','public/style.css','build.mjs','buffer.mjs','vercel.json','package.json','LICENSE'].map(f=>'<a class="item" href="/source/'+f.replace('/','-')+'.txt">'+f+' ↗</a>').join(''))
 home()
 }).catch(e=>alertBox('<h3>Couldn’t load this record</h3><p>'+esc(e.message)+'</p>'+link('#home','Home')))
}
window.onhashchange=route
route()
