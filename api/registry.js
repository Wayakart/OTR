import {turnstile} from '../turnstile.mjs'
import {part,prepareMedia,serve} from '../media-store.mjs'
import {roles,sizes} from '../media.mjs'
import {ensureArchive,archiveLimit,quote} from '../archive.mjs'
import {checkCallouts} from '../pump.mjs'
import {createHash} from 'node:crypto'
import {manifest,status,tally,rules,due,waiting,nextEligibility,begin,admit,finalize,isOpen,refresh} from '../protocol.mjs'
import {address,demand,verify,holder,balances,holdingCheck,prepare,receipt,checkMint,memoText,rpc} from '../chain.mjs'
import {storage,update,ballotWriter} from '../store.mjs'
import {cluster,selectCluster,onCluster,mainnetEnabled} from '../cluster.mjs'
const hash=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex')
const validId=id=>demand(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id),'Invalid profile ID')
const profileKey=id=>'profiles/'+id
async function profile(store,id){
 validId(id)
 const p=(await store.read(profileKey(id)))?.data
 demand(p&&hash(p)===id,'Profile unavailable')
 return p
}
async function settle(db,time,call){
 let changed=false
 for(const claim of db.claims.filter(x=>x.holdMs&&(isOpen(x)||x.id===db.active))){
  if(due(claim,time)){
   finalize(db,claim,time,await holdingCheck(claim,time,call))
   changed=true
  }else if(isOpen(claim)&&time>=claim.expires)finalize(db,claim,time)
 }
 const c=db.claims.at(-1)
 if(!isOpen(c)||c.holdMs)return changed
 refresh(db,c,time)
 if(!isOpen(c))return changed
 const legacyDue=c.ready&&time>=c.ready&&c.ready<=c.expires
 finalize(db,c,time,legacyDue?await balances(c,call):null)
 return changed
}
export async function snapshot(store,mint,now,call){
 let prior
 const db=await update(store,mint,db=>{
  prior=deadlines(db)
  return settle(db,now(),call)
 })
 await wake(db,prior,now)
 return db
}
function deadlines(db){
 return db.claims.flatMap(c=>{
  const at=nextEligibility(c)
  return at&&(c.closed||at<=c.expires)?[at]:[]
 })
}
async function wake(db,prior,now,send){
 if(!send&&!process.env.VERCEL)return
 for(const at of deadlines(db)){
  if(prior?.includes(at))continue
  try{
   send??=(await import('@vercel/queue')).send
   await send('otr-check',{mint:db.mint,network:cluster()},{
    delaySeconds:Math.max(1,Math.ceil((at-now())/1000)),retentionSeconds:172800})
  }catch{console.error('OTR eligibility scheduling failed',db.mint)}
 }
}
async function mapLimit(items,fn){
 const out=[];let j=0
 await Promise.all(Array.from({length:Math.min(items.length,6)},async()=>{
  while(j<items.length){const i=j++;out[i]=await fn(items[i])}
 }))
 return out
}
export async function scheduleRound(c,now,send){
 const data={mint:c.mint,network:cluster()}
 await Promise.all([c.at+900000,c.expires].map(at=>send('otr-check',data,{
  delaySeconds:Math.max(1,Math.ceil((at-now())/1000)),retentionSeconds:172800
 })))
}
async function enqueue(c,now){
 const {send}=await import('@vercel/queue')
 await scheduleRound(c,now,send)
}
export function createHandler({gate,sendWake,open=storage,now=Date.now,call=rpc,schedule=enqueue,storeProfile=ensureArchive,price=quote}={}){
 const writers={devnet:ballotWriter(),mainnet:ballotWriter()}
 return async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const send=x=>res.status(200).json(x)
 try{
 const network=cluster(),writeBallot=writers[network]
 const domain=req.headers.host, q=req.query
 if(req.method==='GET'){
  res.setHeader('Access-Control-Allow-Origin','*')
  if(q.config)return send({network,turnstile:gate?.sitekey,version:2,mainnetEnabled:mainnetEnabled()})
  if(q.check)return send(await checkMint(q.check,call))
 }
 if(req.method!=='GET'){
  demand(req.method==='POST'&&req.headers.origin==='https://'+domain&&req.headers['content-type']==='application/json','Use the same origin')
  const b=req.body
  address(b.account)
  if(gate){
   if(b.action==='challenge'){
    validId(b.id)
    return send({proof:await gate.issue(b,domain,network,now())})
   }
   const proposal=['prepare','part','publish'].includes(b.action)
   demand(proposal||['endorse','flag','withdraw'].includes(b.action),'Unknown action')
   if(!proposal)validId(b.id)
   gate.check(proposal?{...b,id:hash(manifest(b.profile)),action:'proposal'}:b,domain,network,now())
  }
 }
 const store=await open()
 if(req.method==='GET'){
  if(q.capacity)return send({...await store.capacity(),backend:store.backend})
  if(q.id){
   const p=await profile(store,q.id)
   const db=await snapshot(store,p.mint,now,call)
   const c=db.claims.find(c=>c.id===q.id)
   demand(c,'Unregistered proposal')
   if(q.image){
    demand((db.active===c.id||q.preview==='1')&&roles.includes(q.image)&&p[q.image],'Image unavailable')
    if(p[q.image].sha256)return await serve(store,res,c.id,q.image,p[q.image],q.original==='1')
    res.setHeader('Content-Type','image/webp')
    return res.status(200).send(Buffer.from(p[q.image].split(',')[1],'base64'))
   }
   if(q.pump==='1')return send(await checkCallouts(c,process.env.PUMP_API_KEY))
   const ar=c.archive||(c.mirror?(await store.read('archives/'+c.id))?.data||{state:'requested'}:{state:'off'})
   const {ballots,history,...meta}=c
   return send({...meta,...status(c),network,eligibility:waiting(c).map(({account,action,eligibleAt})=>({account,action,eligibleAt})),profile:p,archive:ar,pumpConfigured:!!process.env.PUMP_API_KEY,evidence:history,clusters:tally(c).clusters})
  }
  const mints=q.mint?[address(q.mint)]:await store.mints()
  const all=await mapLimit(mints,m=>snapshot(store,m,now,call))
  if(q.events){
   const seq=Number(q.after||0)
   demand(!q.after||q.mint&&Number.isSafeInteger(seq)&&seq>=0,'Use a per-mint cursor')
   return send(all.flatMap(db=>db.log.filter(e=>e.seq>seq)).sort((a,b)=>a.at-b.at||a.seq-b.seq))
  }
  if(q.feed){
   demand(['latest','recent-updates','cto'].includes(q.feed),'Unknown feed')
   const live=all.flatMap(db=>db.claims.filter(c=>c.id===db.active))
    .filter(c=>q.feed!=='recent-updates'||now()-c.approvedAt<=86400000).sort((a,b)=>b.approvedAt-a.approvedAt)
   return send(await mapLimit(live,async c=>{
    const p=await profile(store,c.id),url='https://'+domain
    const image=k=>p[k]?url+'/api/registry?network='+network+'&id='+c.id+'&image='+k:null
    const date=new Date(c.approvedAt).toISOString()
    return {url:url+(network==='devnet'?'/?network=devnet':'/')+'#claim/'+c.id,chainId:'solana',tokenAddress:c.mint,icon:image('icon'),header:image('header'),...Object.fromEntries(roles.filter(k=>p[k]?.motion).map(k=>[k+'Animated',image(k)+'&original=1'])),artworkIds:Object.fromEntries(Object.entries(c.archive?.media||{}).map(([k,v])=>[k,v.id])),description:p.description,revision:c.id,arweaveId:c.archive?.id,updatedAt:date,...(q.feed==='cto'?{claimDate:date}:{}),links:[...(p.social?[{type:'twitter',url:p.social}]:[]),...(p.website?[{label:'Website',url:p.website}]:[])]}
   }))
  }
  const rows=all.flatMap(db=>db.claims.map(status)).sort((a,b)=>b.at-a.at)
  if(!q.cards)return send(rows)
  demand(['recent','live'].includes(q.cards),'Unknown card list')
  const cards=q.cards==='live'?rows.filter(r=>['submitted','pending'].includes(r.status)&&r.expires>now()):rows
  // Only the first page needs artwork. Avoid sending URLs, ballots or media bytes.
  const page=await mapLimit(cards.slice(0,12),async r=>{
   if(r.status==='quarantined')return r
   const p=await profile(store,r.id)
   return {...r,name:p.name,description:p.description,icon:!!p.icon,header:!!p.header}
  })
  return send(page.concat(cards.slice(12)))
 }
 const b=req.body,account=b.account
 if(['prepare','part','publish'].includes(b.action)){
  const p=manifest(b.profile),{mint}=p,id=hash(p),mirror=true
  demand(roles.every(k=>!p[k]||p[k].sha256),'Use separate artwork uploads')
  demand(Buffer.byteLength(JSON.stringify(p))<=archiveLimit,'Reduce artwork size')
  await checkMint(mint,call)
  const text=memoText(mint,id,mirror)
  if(b.action==='prepare'){
   const db=await snapshot(store,mint,now,call)
   demand(!isOpen(db.claims.at(-1)),'A vote is already open for this mint')
   demand(!db.claims.some(c=>c.id===id),'Already published')
   if(store.capacity){
    const slots=await store.capacity(account,mint,id)
    demand(slots.used<slots.limit,'All five slots are occupied. Please try later.')
   }
   let payment
   try{payment=await price(store,id,sizes(p))}
   catch(e){if(e.public)throw e;demand(false,'Could not get an Arweave quote. No transaction sent. Try again.')}
   return send({id,network,payment,...await prepare(account,text,call,payment)})
  }
  const payment=b.payment??null
  const slot=await receipt(b.tx,account,text,call,payment)
  const current=await snapshot(store,mint,now,call)
  if(current.claims.some(c=>c.id===id&&c.tx===b.tx))return send({ok:true,id})
  demand(!isOpen(current.claims.at(-1)),'A vote is already open for this mint')
  demand(!current.claims.some(c=>c.id===id||c.slot>=slot),'Create a fresh proposal after the previous round')
  await store.reserve?.(account,mint,id)
  if(b.action==='part'){
   await part(store,id,p,b)
   return send({ok:true})
  }
  const assets=await prepareMedia(store,id,p)
  const archive=await storeProfile(store,{mint,id,tx:b.tx,profile:p,payment,assets})
  demand(Object.keys(assets).every(k=>archive?.media?.[k]?.state==='accepted'),'Missing artwork receipt')
  demand(archive?.state==='accepted'&&/^[\w-]{43}$/.test(archive.id),'Arweave receipt required before voting')
  let fresh=false
  const db=await update(store,mint,async db=>{
   fresh=false
   if(db.claims.some(c=>c.id===id&&c.tx===b.tx))return false
   await settle(db,now(),call)
   demand(!isOpen(db.claims.at(-1)),'A vote is already open for this mint')
   demand(!db.claims.some(c=>c.id===id||c.slot>=slot),'Create a fresh proposal after the previous round')
   if(!await store.save(profileKey(id),p))await profile(store,id)
   begin(db,{holdMs:rules.hold,mint,id,tx:b.tx,slot,account,at:now(),mirror,archive,payment:payment&&{recipient:payment.recipient,lamports:payment.lamports,destination:payment.destination}})
   fresh=true
   return true
  })
  if(fresh){
   try{await schedule(db.claims.at(-1),now)}
   catch{console.error('OTR scheduling failed. Read-triggered checks remain enabled.',mint)}
  }
  return send({ok:true,id})
 }
 const {action,id,time,signature}=b
 validId(id)
 demand(typeof signature==='string'&&signature.length<=90,'Invalid signature')
 const {mint}=await profile(store,id)
 const e={account,mint,id,time,signature,domain,action,network}
 verify(e,domain,now())
 const original=(await store.read('mints/'+mint))?.data?.claims.find(c=>c.id===id)
 demand(original,'Unknown vote')
 if(original.ballots[account]?.signature===signature)return send({ok:true,status:status(original)})
 demand(isOpen(original)||original.closed==='active'&&action==='flag','Voting has closed')
 if(action!=='withdraw')e.proof=await holder(account,original,call,now())
 let closed=false,prior
 const db=await writeBallot(store,mint,async db=>{
  closed=false
  prior=deadlines(db)
  const c=db.claims.find(c=>c.id===id)
  if(c.ballots[account]?.signature===signature)return false
  const at=now()
  try{verify(e,domain,at)}catch(err){err.ballotRejection=true;throw err}
  await settle(db,at,call)
  if(!isOpen(c)&&!(db.active===id&&action==='flag')){closed=true;return true}
  const old=c.ballots[account]
  try{
   demand(!old||time>old.time,'Stale vote')
  demand(!old||old.action!==action||old.invalid,'Already recorded')
  demand(action!=='withdraw'||old&&old.action!=='withdraw','No ballot to withdraw')
  if(old&&action!=='withdraw'&&old.action==='withdraw')demand(at-old.at>=10000,'Wait ten seconds before signing again')
  }catch(err){err.ballotRejection=true;throw err}
  admit(db,c,{...e,at})
  if(c.holdMs?due(c,at):isOpen(c)&&c.ready&&at>=c.ready)await settle(db,at,call)
  return true
 })
 await wake(db,prior,now,sendWake)
 demand(!closed,'Voting has closed')
 return send({ok:true,seq:db.log.length,status:status(db.claims.find(c=>c.id===id))})
 }catch(e){
  return res.status(e.conflict?409:e.public?400:503).json({error:e.public?e.message.slice(0,130):'Request unavailable. Refresh and retry.'})
 }
 }
}
const gate=process.env.VERCEL_ENV==='production'||process.env.OTR_TURNSTILE_SECRET
 ?turnstile(process.env.OTR_TURNSTILE_SECRET,process.env.OTR_TURNSTILE_SITEKEY||'0x4AAAAAAHE9Cv6gW7rpUD0g'):undefined
const handle=createHandler({gate})
export default function registry(req,res){
 const selected=selectCluster(req.query.network)
 if(!selected)return res.status(400).json({error:'Invalid or unavailable network'})
 return onCluster(selected,()=>handle(req,res))
}
