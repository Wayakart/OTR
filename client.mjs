import {sources} from './sources.mjs'
import {challenge} from './challenge.mjs'
import {wallet,checkAccount,connected} from './connect.mjs'
import {formFields} from './form.mjs'
import {convert,sendArt,saveArt,clearArt} from './editor-media.mjs'
import {roles,sizes} from './media.mjs'
import {transaction,memoText} from './payment.mjs'
import {PublicKey} from '@solana/web3.js'
import bs58 from 'bs58'
import {manifest,message,begin,admit,finalize,status} from './protocol.mjs'
const $=x=>document.querySelector(x),app=$('#app'),dlg=$('dialog')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const params=new URLSearchParams(location.search)
const requested=params.has('network')?params.get('network'):undefined
const scoped=path=>network?path+(path.includes('?')?'&':'?')+'network='+network:path
const get=async(q='',data)=>{const r=await fetch(scoped('/api/registry'+q),data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{});const j=await r.json();if(!r.ok)throw Error(j.error||'Registry unavailable');return j}
let sitekey
async function authorize(purpose,id,account,parent){
 if(!sitekey)return {}
 const token=await challenge(sitekey,purpose,parent)
 if(!parent.isConnected||parent.closest('dialog')&&!dlg.open)throw Error('Verification cancelled.')
 const time=Date.now()
 const {proof}=await get('',{action:'challenge',purpose,id,account,time,token})
 if(!proof)throw Error('Verification failed. Try again.')
 return {proof,time}
}
function alertBox(html){$('#pop').innerHTML=html;dlg.showModal()}
const btn=(s,id,cls='blue')=>'<button class="'+cls+'" id="'+id+'">'+s+'</button>'
function on(id,fn){const el=$('#'+id);el.onclick=async()=>{
 el.disabled=true
 try{await fn()}catch(e){
  alertBox('<h3>Action paused</h3><p>'+esc(e.message)+'</p>')
 }finally{el.disabled=false}
}}
const link=(href,title,cls='light')=>'<a class="btn '+cls+'" href="'+href+'">'+title+'</a>'
const page=(k,h,s)=>'<div class="narrow"><span class="label">'+k+'</span><h2>'+h+'</h2>'+s+'</div>'
const holdRule='<p><strong>Vote now. Hold for five minutes.</strong> You can buy after the proposal starts. Votes and flags count once the checked token account has held a positive balance for five continuous minutes. Time held before signing counts. No second signature is needed while you hold.</p><p>Selling out resets the clock. If OTR finds a zero balance, that vote drops out. Buy back and sign again. A partial sale is fine if the balance stays positive.</p>'
function eligibilityMarkup(r){
 if(!r.holdMs)return '<p>Legacy round · Five of the 10 independent holders must have held before the memo. Only reports from prior holders count toward quarantine.</p>'
 const rows=r.eligibility||[]
 const own=rows.findIndex(v=>v.account===connected()?.address)
 const render=(v,i)=>'<p><strong>'+(v.account===connected()?.address?'Your ':esc(v.account.slice(0,5))+'…'+esc(v.account.slice(-4))+' · ')+(v.action==='flag'?'flag':'vote')+'</strong> · Pending eligibility · <span data-wait="'+i+'"></span></p>'
 const rest=rows.map((v,i)=>i===own?'':render(v,i)).join('')
 return '<section id="eligibility" aria-label="Pending eligibility">'+(own>=0?render(rows[own],own):'')+(rows.length>3?'<details><summary>'+(own>=0?'Other pending signatures':'Pending signatures')+' ('+(rows.length-(own>=0?1:0))+')</summary>'+rest+'</details>':rest)+'</section>'+holdRule
}
function renderTimers(r){
 document.querySelectorAll('[data-wait]').forEach(el=>{
  const at=r.eligibility[Number(el.dataset.wait)].eligibleAt
  const seconds=Math.max(0,Math.ceil((at-Date.now())/1000))
  el.textContent=r.status!=='active'&&at>r.expires?'Too late for this round':seconds?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'Checking balance…'
 })
}
const steps='<div class="band">'+[['01','Propose a CTO','Paste the CA and update the art and links. One Solana transaction records the proposal and covers any Arweave cost.'],['02','Holders vote','15 minutes minimum, one hour maximum. Approval takes 10 independent holders. Voting is free. Each vote counts after five minutes of holding.'],['03','OTR indexes it','Once the time and vote thresholds are met, OTR checks balances and publishes automatically. Terminals can pull the update.']].map(([i,h,p])=>'<div><span class="label">/ '+i+'</span><h3>'+h+'</h3><p>'+p+'</p></div>').join('')+'</div>'
function poster(n){
 let a=''
 for(let i=0;i<10;i++){
 const x=9+i%5*88,y=13+Math.floor(i/5)*115,fill=i<n?(i===3||i===6?'#c4ff64':'#fffef3'):'#6579ff'
 a+='<g transform="translate('+x+' '+y+')" fill="'+fill+'"><path d="M15 6h44v8h8v42h-8v8H15v-8H7V14h8z M12 70h50v8h10v20H2V78h10z"/><g fill="#243fff"><path d="M21 28h7v10h-7zm25 0h7v10h-7z"/><path fill="none" stroke="#243fff" stroke-width="5" d="'+(i<n?'M25 44v5h23v-5':'M27 48h20')+'"/></g>'+(i%3===0?'<path d="M1 23h72V12H57V1H17v11H1z" fill="#101319"/>':i%3===1?'<path fill="#111" d="M10 25h55v6H54v10H42V31H31v10H17V31h-7z"/>':'')+'</g>'
 }
 return '<div class="poster"><div class="row"><span class="label" style="color:white">Community takeover</span><span class="tag">Demo</span></div><svg viewBox="0 0 445 236" role="img" aria-label="Ten pixel art holders">'+a+'</svg><div class="row"><strong>'+n+' / 10</strong><small>'+(n===10?'QUORUM REACHED':'HOLDERS BACKING')+'</small></div><div class="meter"><i style="width:'+n*10+'%"></i></div></div>'
}
function routes(example=false){
 return '<section class="routes"><div class="method"><div class="row"><strong>Wallet message</strong><span class="tag">'+(example?'Demo':'Available')+'</span></div><p>Sign readable text with Phantom. No token transfer or voting fee.</p>'+btn(example?'Add demo endorsement':'Endorse with wallet',example?'plus':'endorse')+'</div><small class="soon">Pump callouts coming soon</small></section>'
}
const roadmap='<article id="progress"><span class="label">Open development / v0.5</span><h2>Roadmap</h2><p>One proposal per mint today. Pump voting and rival proposals are next.</p>'+[
 ['Now','Automatic CTO voting','Holders sign for free, even if they just bought. Votes and flags count after five minutes of holding. Linked wallets count together. OTR checks balances again before indexing. Only approved links reach the terminal feed.'],
 ['Next 01','Vote with a Pump callout','Verify the author’s wallet, holdings and exact proposal. Handle deleted posts and count a holder only once across Pump and wallet votes.'],
 ['Next 02','Rival CTOs','Let another community challenge an open claim. Show both proposals without sending unapproved links to terminals. A qualifying challenge would open a one-hour vote with a two-thirds threshold and a public outcome.'],
 ['Planned','Stronger bundle detection','Compare wallet histories with external cluster data such as Bubblemaps. Test both missed bundles and false matches from exchanges. Keep the core vote independent of paid providers.'],
 ['Planned','Fomo support','Connect a thesis to a verified position and the proposal code. Use the same vote and withdrawal rules across apps.'],
 ['Planned','Creators and community admins','Prove the original creator from the launch transaction. Support optional shared administration without treating fee recipients as owners.'],
 ['Planned','Independent indexers','Publish signed evidence across multiple relays, discover proposals directly from memos and confirm permanent Arweave copies. Today, anyone can replay the records collected by one relay.'],
 ['If needed','Growth expenses','Voting is free. OTR charges $0 today. The proposer covers Solana fees and any Arweave storage cost. If adoption pushes RPC, hosting or indexing beyond free limits, we may introduce a $1–$5 infrastructure contribution per proposal. We would publish the costs and show the exact amount before signing. This would never buy votes, priority or approval.'],
 ['Planned','Terminal integrations','Test live updates, removals and recovery with trading terminals. Publish working integrations and wallet test results so communities can check what is supported.']
 ].map(([a,b,c],i)=>'<details'+(i===1||i===2||b==='Growth expenses'?' open':'')+'><summary><span class="tag">'+a+'</span>'+b+'</summary><p>'+c+'</p></details>').join('')+'</article>'
function home(){app.innerHTML='<div class="hero"><div><span class="label">✳ &nbsp; Open Token Registry / Solana</span><h1 class="pitch">Decentralized<br><b>CTO proposals</b><br>on an open source index.</h1><p>Holders vote for at least 15 minutes. Once the threshold holds and balances check out, OTR indexes the update automatically.</p><div class="actions">'+link('#registry','Propose a CTO ↗','blue')+link('#demo','Try the demo')+'</div><small>One proposal per mint · No listing fee · Single relay pilot</small></div><a href="#demo">'+poster(8)+'</a></div>'+steps+liveSection+roadmap;liveCards()}
function demo(n=8,methods=false,scene='vote'){
 const db={claims:[],log:[]},c=begin(db,{id:'demo',mint:'PIXEL',at:0,holdMs:300000})
 for(let k=0;k<n;k++){
  const bundle=scene==='linked'
  admit(db,c,{account:'holder'+k,action:'endorse',mint:'PIXEL',id:'demo',time:1,at:1000,
   proof:{peers:[],slot:100*k,tx:bundle?'shared':'tx'+k,token:'token'+k,since:-300000}})
 }
 if(scene==='terminal')finalize(db,c,900000,{holdings:Object.keys(c.ballots).map(account=>({account,slot:2000,since:-300000}))})
 const r=status(c),qualified=!!r.ready,live=r.status==='active',linked=scene==='linked'
 const headline=live?'Profile approved.':linked?'11 linked wallets, one vote.':qualified?'Quorum reached.':'Back a takeover.'
 const details=live?'The simulated clock reached minute 15. The balance check passed. A terminal can now display the approved update.':linked?'These test wallets share one distribution transaction. They count together. A terminal gets no links.':qualified?'10 independent holders have each held for five minutes. At minute 15, OTR checks balances and indexes the update automatically.':'Try two more endorsements, then see the update reach a terminal. The same voting rules run here with example data.'
 const extra=live?'<section class="box"><span class="label">Demo terminal / approved</span><h3>$PIXEL</h3><p>example.org · Community page</p><small>Events · '+db.log.map(e=>e.kind).join(' → ')+'</small></section>':''
 app.innerHTML='<div class="grid"><div><span class="label">Interactive example / $PIXEL</span><h2>'+headline+'</h2><p>'+details+'</p><div class="actions">'+btn(live||linked?'Restart demo':qualified?'See automatic indexing':'Vote with wallet','choose')+(!linked?btn('Test 11 linked wallets','bundle','light'):'')+link('#registry','Registry')+'</div><small>Simulation only · No wallet or transaction</small></div>'+poster(r.verified)+'</div>'+extra+'<div id="choices">'+(qualified||linked?'':routes(true))+'</div>'+steps
 on('choose',()=>live||linked?demo():qualified?demo(10,false,'terminal'):$('#choices').scrollIntoView())
 if(!linked)on('bundle',()=>demo(11,false,'linked'))
 if(!qualified&&!linked){
  on('plus',()=>{demo(n+1);scrollTo(0,0)})
 }
 if(methods)$('#choices').scrollIntoView()
}
const isVoting=r=>['submitted','pending'].includes(r.status)&&r.expires>Date.now()
function row(r,compact=false){
 const open=isVoting(r),show=r.status!=='quarantined'
 const image=k=>esc(scoped('/api/registry?id='+r.id+'&preview=1&image='+k))
 const art=show&&r.header?'<img loading="lazy" decoding="async" alt="" src="'+image('header')+'">':''
 const icon=show&&r.icon?'<img loading="lazy" alt="" src="'+image('icon')+'">':'✳'
 const time=open?Math.ceil((r.expires-Date.now())/60000)+' min left':new Date(r.at).toLocaleDateString()
 const title=show?r.name||'Token proposal':'Quarantined proposal'
 const mint=compact?r.mint.slice(0,6)+'…'+r.mint.slice(-6):r.mint
 const count=r.verified+' / 10 independent holders'
 return '<a class="proposal-card" href="#claim/'+esc(r.id)+'"><div class="card-art">'+(art||'<span aria-hidden="true">✳</span>')+'</div>'+
  '<div class="card-body"><div class="card-title"><div class="card-icon">'+icon+'</div><strong>'+esc(title)+'</strong><span class="tag">'+esc(r.status)+'</span></div>'+
  '<small class="card-mint" title="'+esc(r.mint)+'">'+esc(mint)+'</small>'+
  (show&&r.description?'<p>'+esc(r.description)+'</p>':'')+
  '<div class="card-count"><strong>'+count+'</strong><span>'+esc(time)+'</span></div>'+
  '<div class="card-track"><i style="width:'+Math.min(100,10*r.verified)+'%"></i></div>'+
  '<div class="card-count"><span>'+r.signatures+' signature'+(r.signatures===1?'':'s')+'</span><b>'+(open?'Review & vote':'View proposal')+' ↗</b></div></div></a>'
}
const liveSection='<section class="live-section" aria-labelledby="live-title"><div class="row"><h2 id="live-title">Live proposals</h2><a class="text" href="#registry">View registry ↗</a></div><div class="live-scroll" tabindex="0" aria-label="Open proposals"><p>Loading proposals…</p></div></section>'
function liveCards(){
 const track=$('.live-scroll')
 let prev=''
 async function update(){
  if(!track.isConnected)return
  try{
   if(document.hidden)return
   const rows=await get('?cards=live')
   if(!track.isConnected)return
   const html=rows.filter(isVoting).map(r=>row(r,true)).join('')||'<p>No open votes right now. <a href="#registry" class="text">Propose a CTO ↗</a></p>'
   if(html!==prev){
    const x=track.scrollLeft,focus=track.contains(document.activeElement)&&document.activeElement.getAttribute('href')
    track.innerHTML=html
    prev=html
    track.scrollLeft=x
    if(focus)Array.from(track.querySelectorAll('a')).find(a=>a.getAttribute('href')===focus)?.focus({preventScroll:true})
   }
  }catch{
   if(!prev)track.innerHTML='<p>Live proposals unavailable. <a class="text" href="#registry">Open registry ↗</a></p>'
  }finally{if(track.isConnected)refreshTimer=setTimeout(update,60000)}
 }
 update()
}
async function registry(m=''){
 app.innerHTML=page('Solana / '+network,'Token registry','<p>Look up a mint or start a community takeover. Submissions stay separate from the approved feed.</p><input aria-label="Solana mint" placeholder="Paste a Solana mint address" id="mint"><div class="actions">'+btn('Look up mint','lookup')+link('#demo','Try a demo')+'</div><div id="list">Loading submissions…</div>')
 $('#mint').value=m
 on('lookup',()=>{
  const el=$('#mint')
  try{const v=new PublicKey(el.value.trim()).toBase58();fieldError(el);location.hash='registry/'+v}
  catch{fieldError(el,'Paste a valid Solana mint address.');el.focus()}
 })
 $('#mint').onkeydown=e=>{if(e.key==='Enter')$('#lookup').click()}
 const list=$('#list')
 const slots=await get('?capacity=1')
 if(!list.isConnected)return
 list.insertAdjacentHTML('beforebegin','<p><strong>'+slots.used+' / '+slots.limit+' proposal slots occupied</strong> · One open proposal per wallet and per token.'+(slots.used>=slots.limit?' All slots are busy. Voting stays open. Check again by '+new Date(slots.next).toLocaleTimeString()+'.':'')+'</p>')
 const rows=await get('?cards=recent'+(m?'&mint='+encodeURIComponent(m):''))
 if(!list.isConnected)return
 const current=rows.find(r=>['pending','submitted'].includes(r.status))
 list.innerHTML=(m?current?link('#claim/'+current.id,'Vote on the open proposal ↗','blue'):slots.used>=slots.limit?'<button disabled>All slots occupied</button>':link('#new/'+encodeURIComponent(m),'Propose a profile ↗','blue'):'')+'<h3>'+(m?'Matching proposals':'Recent proposals')+'</h3>'+(rows.map(r=>row(r)).join('')||'<p>No submissions yet. Try the interactive example or look up a mint.</p>')
 if(m){try{const info=await get('?check='+encodeURIComponent(m));list.insertAdjacentHTML('afterbegin','<p>Mint confirmed · '+esc(info.metadata)+' · '+info.decimals+' decimals</p>')}catch(e){fieldError($('#mint'),e.message);list.querySelector('a[href^="#new/"]')?.remove()}}
}
let network,refreshTimer
function fieldError(el,msg=''){
 const id=el.id+'-error'
 let note=document.getElementById(id)
 if(!note){
  note=document.createElement('span')
  note.id=id;note.className='field-error';note.setAttribute('role','alert')
  el.insertAdjacentElement('afterend',note)
  el.setAttribute('aria-describedby',id)
  el.addEventListener('input',()=>{
   fieldError(el)
   if(['website','social'].includes(el.id)){
    const other=el.id==='website'?$('#social'):$('#website')
    if(document.getElementById(other.id+'-error')?.textContent.includes('Only one is required'))fieldError(other)
   }
  })
 }
 note.textContent=msg
 if(msg)el.setAttribute('aria-invalid','true')
 else el.removeAttribute('aria-invalid')
}
const storageKey=mint=>'otr:receipt:'+network+':'+mint
async function recover(payload){
 const {tx,profile}=payload,done=new Set()
 const waits=new Map([
  ['Waiting for finality','Waiting for Solana to confirm your transaction…'],
  ['Waiting for storage credit','Waiting for the storage payment to clear…'],
  ['Waiting for Arweave','Waiting for the Arweave upload to finish…']
 ])
 app.innerHTML=page('Signed proposal · '+network,'Submitting your CTO','<div id="receipt"><progress aria-label="Submitting your CTO"></progress><p role="status">Confirming your transaction and uploading your profile…</p><small>Transaction · '+esc(tx)+'</small></div>')
 const rec=$('#receipt'),status=rec.querySelector('[role=status]')
 scrollTo(0,0)
 try{
  const roundId=await digest(profile)
  if(!rec.isConnected)return
  if(sitekey&&!payload.proof)Object.assign(payload,await authorize('proposal',roundId,payload.account,status))
  for(let i=0;i<24&&rec.isConnected;i++){
   try{
    await sendArt(roundId,payload,get,done)
    status.textContent='Registering your proposal…'
    const {id}=await get('',payload)
    if(id!==roundId)throw Error('Could not confirm the proposal ID.')
    if(roles.some(k=>profile[k]?.sha256))await clearArt(id).catch(()=>{})
    try{localStorage.removeItem(storageKey(profile.mint))}catch{}
    if(rec.isConnected)location.hash='claim/'+id
    return
   }catch(e){
    if(e.message.startsWith('Verification required'))delete payload.proof
    if(!waits.has(e.message))throw e
    status.textContent=waits.get(e.message)
   }
   await new Promise(r=>setTimeout(r,2500))
  }
  throw Error('Confirmation is taking longer than expected.')
 }catch(e){
  if(!rec.isConnected)return
  app.innerHTML=page('Signed proposal · '+network,'Submission paused','<p>Keep your transaction receipt. You can continue without signing again.</p><small>'+esc(tx)+'</small><div class="actions">'+btn('View details','showIssue','light')+'</div>')
  const details=$('#showIssue')
  const show=()=>{
   alertBox('<h3>Submission paused</h3><p role="alert">'+esc(e.message)+'</p><p>Retry with the same transaction. No new signature or payment is needed.</p>'+btn('Retry','retry'))
   on('retry',async()=>{
    if(!details.isConnected||!dlg.open)return
    dlg.close()
    $('#pop').replaceChildren()
    await recover(payload)
   })
  }
  on('showIssue',show)
  show()
 }
}
const digest=async p=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(p)))),i=>i.toString(16).padStart(2,'0')).join('')
function editor(mint){
 new PublicKey(mint)
 app.innerHTML=page('New proposal','Start a takeover','<small>'+esc(mint)+'</small><p>The pilot allows five open proposals, one per wallet and token. Your profile goes to Arweave. One Solana transaction records its fingerprint and pays any storage cost. OTR charges no listing fee.</p>'+[['name','Community name'],['description','Description'],['website','Website · example.com'],['social','X profile or community · @handle or x.com link'],['icon','Logo · 1000 × 1000 px · up to 1 MB'],['header','Banner · 2048 × 683 px · up to 2 MB']].map(([i,l])=>'<label>'+l+(i==='description'?'<textarea id="description" maxlength="360"></textarea>':'<input id="'+i+'" '+(['icon','header'].includes(i)?'type="file" accept="image/jpeg,image/png,image/webp,image/gif"':'')+'>')+'</label>').join('')+ '<p>Static images · JPEG, PNG or WebP up to 10 MB before compression. We center-crop and convert to WebP.</p><p>GIF or animated WebP · Square logo up to 512 × 512 and 3 MB. Banner up to 1500 × 500 and 5 MB, 3:1. Animations stay at their original size. Smaller files cost less to store.</p><p>'+(network==='devnet'?'Devnet accepts free storage only. Use a small image or leave artwork blank.':'')+'</p><p>Your artwork, description and links will be public and permanent, even if the vote fails. Voting starts once Turbo accepts the upload for Arweave.</p>'+btn('Review proposal','review')+'<div id="receipt"></div>')
 let saved;try{saved=localStorage.getItem(storageKey(mint))}catch{}
 if(saved){
  const body=JSON.parse(saved)
  app.innerHTML=page('Signed proposal · '+network,'Resume your submission','<p>This browser has a saved transaction for this mint. Continue with the existing receipt. No new payment or signature is needed.</p><div id="receipt"><small>'+esc(body.tx)+'</small><div class="actions">'+btn('Resume without signing','resume')+'</div></div>')
  on('resume',()=>recover(body))
  return
 }
 on('review',async()=>{
 const keys=['name','description','website','social']
 const inputs=Object.fromEntries([...keys,...roles].map(k=>[k,$('#'+k)]))
 const {values,errors}=formFields(Object.fromEntries(keys.map(k=>[k,inputs[k].value])))
 const files={},fields={},views=[]
 for(const k of roles){
  let converted
  try{converted=await convert(k,inputs[k].files[0])}
  catch(e){errors[k]=e.name==='InvalidStateError'?'This image could not be decoded. Choose a different file.':e.message;continue}
  if(!converted)continue
  files[k]=converted.blob
  fields[k]=converted.info
 }
 if(!inputs.name.isConnected)return
 for(const [key,el] of Object.entries(inputs))fieldError(el,errors[key])
 const first=Object.keys(inputs).find(key=>errors[key])
 if(first){inputs[first].focus();return}
 for(const k of ['website','social'])inputs[k].value=values[k]
 for(const k of Object.keys(files)){
  const url=URL.createObjectURL(files[k])
  views.push('<div><img width="160" alt="'+k+'" src="'+url+'"><br><small>'+fields[k].width+' × '+fields[k].height+' · '+(fields[k].bytes/1000).toFixed(1)+' KB</small></div>')
  dlg.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true})
 }
 const profile=manifest({mint,round:crypto.randomUUID().replaceAll('-',''),...values,...fields})
 const id=await digest(profile),bytes=sizes(profile).reduce((a,b)=>a+b,0)
 const artwork=views.join('')
 const pair=await wallet()
 if(!pair||!inputs.name.isConnected)return
 const [w,account]=pair,payload={profile,account}
 const sol=n=>(n/1e9).toFixed(9).replace(/0+$/,'').replace(/\.$/,'')+' SOL'
 const summary='<div class="label">Review proposal · '+network+'</div><h3>'+esc(profile.name)+'</h3><div class="proposal-art">'+artwork+'</div><p>'+esc(profile.description)+'</p><small>'+[profile.website,profile.social].filter(Boolean).map(esc).join('<br>')+'</small>'
 alertBox(summary+'<p id="fee" role="status">Getting the storage and network fees…</p>')
 const panel=$('#fee')
 const current=()=>panel.isConnected&&dlg.open&&inputs.name.isConnected
 async function prepareReview(retry=false){
 if(!current())return
 panel.className=''
 panel.setAttribute('role','status')
 try{
  if(retry||!sitekey){
   panel.textContent='Checking verification settings…'
   const cfg=await get('?config=1')
   if(cfg.network!==network)throw Error('Network changed. Reopen your proposal.')
   if(!current())return
   sitekey=cfg.turnstile
  }
  delete payload.proof
  delete payload.time
  panel.textContent='Preparing proposal…'
  Object.assign(payload,await authorize('proposal',id,account,panel))
  if(!current())return
  panel.textContent='Getting the storage and network fees…'
  const quote=await get('',{...payload,action:'prepare'})
 const {blockhash,id:server,network:chain,fee,payment}=quote
 if(!panel.isConnected||!dlg.open||!inputs.name.isConnected)return
 checkAccount(w,account)
 if(server!==id||network!==chain||!Number.isSafeInteger(fee)||fee<0)throw Error('Manifest or network mismatch')
 const tx=transaction(account,blockhash,memoText(mint,id,true),payment,network)
 const cost=payment?.lamports||0
 const details=payment?'<small>Turbo recipient · '+esc(payment.recipient)+'<br>Storage credit account · '+esc(payment.destination)+'</small><p>One storage transfer and two memos. Any unused Turbo credits stay with the proposal.</p>':'<p>One memo. No SOL transfer.</p>'
 panel.outerHTML='<p>Storage · '+sol(cost)+'<br>Network estimate · '+sol(fee)+'<br>OTR · 0 SOL<br><strong>Estimated total · '+sol(cost+fee)+'</strong></p><small>Wallet priority fees can change the total. Check the final amount in your wallet.</small><details><summary>Transaction details</summary>'+details+'<small>Account · '+esc(account)+'<br>Mint · '+esc(mint)+'<br>SHA256 · '+id+'<br>'+bytes+' bytes</small></details><p>Uploads are public and permanent. A slot can fill before confirmation. Fees may still apply if registration fails. If interrupted, resume in this browser without paying again.</p>'+btn('Submit CTO','sendMemo')
 on('sendMemo',async()=>{
  checkAccount(w,account)
  const key=storageKey(mint)
  if(localStorage.getItem(key))throw Error('A signed submission already exists. Resume without signing.')
  if(Object.keys(files).length)await saveArt(id,files)
  const request={...payload,payment,action:'publish'}
  // Check storage availability before requesting a real signature.
  const probe=key+':probe'
  localStorage.setItem(probe,JSON.stringify(request))
  localStorage.removeItem(probe)
  if(!dlg.open||!inputs.name.isConnected)return
  checkAccount(w,account)
  if(localStorage.getItem(key))throw Error('A signed submission already exists. Resume without signing.')
  const result=await w.signAndSendTransaction(tx)
  const body={...request,tx:result.signature||result}
  try{localStorage.setItem(key,JSON.stringify(body))}catch{body.temporary=true}
  if(!inputs.name.isConnected)return
  dlg.close()
  $('#pop').replaceChildren()
  await recover(body)
 })
 }catch(e){
  if(!current())return
  panel.className='field-error'
  panel.setAttribute('role','alert')
  panel.textContent=e.message+' No transaction sent. '
  panel.insertAdjacentHTML('afterend',btn('Try again','retryReview','light'))
  on('retryReview',async()=>{
   $('#retryReview').remove()
   await prepareReview(true)
  })
 }
 }
 await prepareReview()
 })
}
async function claim(id){
 clearTimeout(refreshTimer)
 const r=await get('?id='+encodeURIComponent(id)),p=manifest(r.profile)
 if(location.hash!=='#claim/'+id)return
 const open=['submitted','pending'].includes(r.status)
 const countdown=(open||r.eligibility?.length)?'<strong id="clock"></strong><p id="deadline"></p>':''
 const tools=open?routes()+btn('Withdraw vote or flag','withdraw','light'):''
 const canFlag=open||r.status==='active'
 if(await digest(p)!==id)throw Error('Proposal hash mismatch')
 const src=k=>p[k]?.sha256?scoped('/api/registry?id='+id+'&image='+k+'&preview=1&original=1'):p[k]
 app.innerHTML=page('Untrusted submission / '+esc(r.status),esc(p.name),'<small>'+esc(p.mint)+'</small><div class="box">'+(p.header?'<img alt="Submitted banner" src="'+src('header')+'">':'')+(p.icon?'<img alt="Submitted logo" width="72" src="'+src('icon')+'">':'')+'<p>'+esc(p.description)+'</p><small>Proposed destinations · Treat as untrusted<br>'+esc(p.website)+'<br>'+esc(p.social)+'</small></div><div class="num">'+r.verified+' / 10</div><p>Independent holders (estimated) · '+r.signatures+' raw endorsement'+(r.signatures===1?'':'s')+' · '+(r.waiting||0)+' awaiting eligibility · '+r.flags+' signed report'+(r.flags===1?'':'s')+' · '+r.reports+' / 3 independent holders reporting</p>'+eligibilityMarkup(r)+countdown+tools+'<div class="actions">'+(canFlag?btn('Flag','flag','light'):'')+btn('Share','share','light')+'</div><p>Messages and wallet addresses are public. Flagging replaces your vote. Reports from 3 independent holders quarantine the profile. Approval locks voting.</p><div class="actions">'+link(scoped('/api/registry?id='+id),'Evidence ↗')+link('#registry/'+p.mint,'History')+'</div>')
 if(r.network!==network)throw Error('Network changed. Reload.')
 if(r.clusters.length){
  $('.num').insertAdjacentHTML('beforebegin','<details><summary>How these votes count</summary><p>OTR counts linked wallets as one holder. Each entry below is an estimate based on wallet activity. Pending signatures are excluded until eligibility is verified.</p>'+r.clusters.map((g,i)=>'<p>Holder '+(i+1)+' · '+(g.flag?'Report':g.support?'Support':'Flag')+(g.prior?' · Prior':'')+'<br><small>'+g.accounts.map(esc).join('<br>')+'</small></p>').join('')+'</details>')
 }
 if(open||r.eligibility?.length){
  let tick=0
  const show=()=>{
   if(location.hash!=='#claim/'+id||!$('#clock'))return
   renderTimers(r)
   const remaining=r.expires-Date.now()
   const left=Math.max(0,Math.ceil(((r.ready||r.at+900000)-Date.now())/1000))
   $('#clock').textContent=!open?'':left?(r.ready?'Automatic check in ':'Minimum review time left ')+Math.floor(left/60)+'m '+left%60+'s':r.ready?'Checking balances…':remaining>0?'Voting closes in '+Math.floor(remaining/60000)+'m '+Math.floor(remaining/1000)%60+'s':'Voting closed · refreshing result'
   $('#deadline').textContent=!open?'':'Voting deadline '+new Date(r.expires).toLocaleString()+'. Votes must qualify by this deadline. Longer-term holders can vote immediately.'
   refreshTimer=setTimeout(async()=>{
    if(++tick%15===0&&!dlg.open&&!app.querySelector('#endorse:disabled,#flag:disabled,#withdraw:disabled')){
     try{const rows=await get('?mint='+p.mint);const latest=rows.find(x=>x.id===id)
      if(latest&&['status','signatures','nextEligibility','waiting','reports','verified','ready','flags'].some(k=>r[k]!==latest[k])){await claim(id);return}
     }catch{$('#deadline').textContent='Refresh delayed. Retrying…'}
    }
    show()
   },1000)
  }
  show()
 }
 const ar=r.archive||{state:'off'}
 const proof=ar.state==='accepted'?'<a class="text" rel="noreferrer" href="https://arweave.net/'+esc(ar.id)+'">View profile on Arweave ↗</a> · Turbo accepted · final settlement unverified':'Legacy proposal · no confirmed Arweave receipt'
 if(open){
  const voter=$('#endorse')
  voter.insertAdjacentHTML('afterend','<small>You must hold the token. Linked wallets count as one holder. Your latest signature replaces your earlier one.</small>')
 }
 $('#share').closest('.actions').insertAdjacentHTML('afterend','<p>'+proof+'</p><a class="text" href="https://explorer.solana.com/tx/'+esc(r.tx)+(network==='devnet'?'?cluster=devnet':'')+'">Inspect signed Solana memo ↗</a>')
 on('share',async()=>{await navigator.clipboard.writeText(location.href);$('#share').textContent='Copied'})
 for(const action of ['endorse','withdraw','flag'])if($('#'+action))on(action,async()=>{
 const pair=await wallet()
 if(!pair)return
 const [w,account]=pair
 const button=$('#'+action)
 const auth=await authorize(action,id,account,button)
 if(!button.isConnected)return
 checkAccount(w,account)
 const e={account,action,id,network,mint:p.mint,time:auth.time??Date.now(),domain:location.host}
 const signed=await w.signMessage(new TextEncoder().encode(message(e)),'utf8')
 const body={...e,proof:auth.proof,signature:bs58.encode(signed.signature||signed)}
 for(let attempt=0;;attempt++){
  try{await get('',body);break}
  catch(err){
   // Spread conflicting writes across instances. Reuse the same signed ballot.
   const conflict=/Concurrent votes/.test(err.message)
   if(conflict ? attempt>=4 : attempt>=2||!/RPC unavailable/.test(err.message))throw err
   await new Promise(r=>setTimeout(r,conflict?1600+Math.random()*3400:3500))
  }
 }
 await claim(id)
 })
}
function route(){
 clearTimeout(refreshTimer)
 dlg.close();scrollTo(0,0)
 const [k,v]=location.hash.slice(1).split('/')
 app.innerHTML='<p>Reading registry…</p>'
 Promise.resolve().then(()=>{
 if(k==='registry')return registry(v)
 if(k==='new')return editor(v)
 if(k==='claim')return claim(v)
 if(k==='demo')return demo()
 if(k==='vote'){app.innerHTML=page('Holder voting','Vote on a proposal','<p>Choose an open proposal and review its links before you sign. Voting is free with Phantom.</p>'+liveSection+'<div class="actions">'+link('#registry','Look up a mint')+link('#proposal','Voting rules')+link('#demo','Try the demo')+'</div>');return liveCards()}
 if(k==='methods')return demo(8,true)
 if(k==='roadmap')return app.innerHTML=page('Open Token Registry','What comes next?',roadmap)
 if(k==='proposal')return app.innerHTML=page('Voting rules','One proposal per mint.',steps+holdRule+'<article><h3>How it works</h3><p>A proposal becomes pending when 3 independent holders endorse it. Approval requires 10 independent holders. Buy at minute 30 and sign right away, and your vote can count at minute 35. If quorum arrives early, the update waits until minute 15. After 15 minutes, qualifying proposals publish as soon as balances are verified. If the threshold is still unmet one hour after registration, the proposal expires and anyone can start again. No reviewer signs off.</p><h3>What counts as an independent holder?</h3><p>OTR estimates which wallets belong together using shared transactions, token transfers and closely timed activity. Linked wallets count as one holder. For example, if 2 of 11 wallets are linked and the rest are independent, that counts as 10 votes.</p><p>These estimates can miss connections or link unrelated traders. OTR cannot verify that each holder is a different person. Reports from 3 independent holders quarantine the update.</p><p>A new vote leaves the last approved profile in place. This pilot collects signatures on one relay. Anyone can replay them.</p>'+link('#roadmap','Roadmap ↗')+'</article>')
 if(k==='api')return app.innerHTML=page('Terminal integration','Index approved links.','<p>Poll the latest snapshot. Replace cached records on success only. Recent updates cover 24 hours. The CTO feed includes claimDate. Use the status API to surface pending counts without links. The waiting field counts signatures awaiting five minutes of holding. The verified field counts independent holders who qualify for approval. Refresh at nextEligibility and wait for the approved feed. Treat raw profiles as untrusted.</p>'+['/token-profiles/latest/v1','/token-profiles/recent-updates/v1','/community-takeovers/latest/v1','/api/registry','/v1/events'].map(s=>'<a href="'+scoped(s)+'"><pre>GET '+scoped(s)+'</pre></a>').join('')+'<p>Replay per mint using the last seq. On approved, replaced or quarantined, refresh the snapshot.</p><pre>GET /v1/events?mint={mint}&amp;after={seq}</pre><pre>GET /v1/solana/{mint}</pre>')
 if(k==='source')return app.innerHTML=page('Apache 2.0 / v0.5','Open by design.','<p>Review the rules, implementation and tests. This pilot has no automatic creator privileges. Wallet grouping uses public heuristics. <a class="text" href="https://github.com/Wayakart/OTR">View Wayakart/OTR on GitHub ↗</a></p>'+sources.map(f=>'<a class="item" href="/source/'+f.replace('/','-')+'.txt">'+f+' ↗</a>').join(''))
 home()
 }).catch(e=>alertBox('<h3>Couldn’t load this record</h3><p>'+esc(e.message)+'</p>'+link('#home','Home')))
}
get('?config=1'+(requested===undefined?'':'&network='+encodeURIComponent(requested))).then(cfg=>{
 if(!['mainnet','devnet'].includes(cfg.network)||(requested!==undefined&&cfg.network!==requested))throw Error('Unknown network')
 sitekey=cfg.turnstile
 network=cfg.network
 $('footer span').textContent='OTR · '+network
 const live=network==='mainnet'
 const text=live?'Mainnet · Real SOL':'Devnet · Test tokens only'
 const swap=cfg.mainnetEnabled?'<a id="swap" href="'+(live?'/?network=devnet':'/?network=mainnet')+'">'+(live?'Switch to devnet':'Switch to mainnet')+'</a>':''
 $('header').insertAdjacentHTML('afterend','<div class="netbar '+network+'"><strong>'+text+'</strong>'+swap+'</div>')
 // Never carry an open claim or a payment into another network.
 if($('#swap'))$('#swap').onclick=e=>{
  if(location.hash.startsWith('#new/')&&!confirm('Switch networks and leave this draft?')){e.preventDefault();return}
  e.currentTarget.hash=['#registry','#demo','#api','#proposal','#roadmap','#source','#methods','#vote'].includes(location.hash)?location.hash:'#registry'
 }
 window.onhashchange=route
 route()
}).catch(()=>app.textContent='Registry unavailable. Reload to retry.')
