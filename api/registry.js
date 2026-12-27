import {archive,archiveLimit,turboClient} from '../archive.mjs'
import {checkCallouts} from '../pump.mjs'
import {createHash} from 'node:crypto'
import {manifest,status,tally,begin,admit,finalize,isOpen,refresh} from '../protocol.mjs'
import {address,demand,verify,holder,balances,prepare,receipt,network,checkMint,memoText,rpc} from '../chain.mjs'
import {storage,update} from '../store.mjs'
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
 const c=db.claims.at(-1)
 if(!isOpen(c))return
 refresh(db,c,time)
 if(!isOpen(c))return
 const due=c.ready&&time>=c.ready&&c.ready<=c.expires
 finalize(db,c,time,due?await balances(c,call):null)
}
export async function snapshot(store,mint,now,call){
 return update(store,mint,db=>settle(db,now(),call))
}
async function mapLimit(items,fn){
 const out=[];let j=0
 await Promise.all(Array.from({length:Math.min(items.length,6)},async()=>{
  while(j<items.length){const i=j++;out[i]=await fn(items[i])}
 }))
 return out
}
export async function scheduleRound(c,now,send){
 const data={mint:c.mint,network}
 await Promise.all([c.at+900000,c.expires].map(at=>send('otr-check',data,{
  delaySeconds:Math.max(1,Math.ceil((at-now())/1000)),retentionSeconds:172800
 })))
}
async function enqueue(c,now){
 const {send}=await import('@vercel/queue')
 await scheduleRound(c,now,send)
}
export function createHandler({open=storage,now=Date.now,call=rpc,schedule=enqueue}={}){
 return async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const send=x=>res.status(200).json(x)
 try{
 const domain=req.headers.host, q=req.query
 if(req.method==='GET'){
  res.setHeader('Access-Control-Allow-Origin','*')
  if(q.config)return send({network,version:2})
  if(q.check)return send(await checkMint(q.check,call))
 }
 const store=await open()
 if(req.method==='GET'){
  if(q.id){
   const p=await profile(store,q.id)
   const db=await snapshot(store,p.mint,now,call)
   const c=db.claims.find(c=>c.id===q.id)
   demand(c,'Unregistered proposal')
   if(q.image){
    demand(db.active===c.id&&['icon','header'].includes(q.image)&&p[q.image],'Image unavailable')
    res.setHeader('Content-Type','image/webp')
    return res.status(200).send(Buffer.from(p[q.image].split(',')[1],'base64'))
   }
   if(q.pump==='1')return send(await checkCallouts(c,process.env.PUMP_API_KEY))
   const ar=c.mirror?(await store.read('archives/'+c.id))?.data||{state:'requested'}:{state:'off'}
   const {ballots,history,...meta}=c
   return send({...meta,...status(c),network,profile:p,archive:ar,pumpConfigured:!!process.env.PUMP_API_KEY,evidence:history,clusters:tally(c).clusters})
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
    const image=k=>p[k]?url+'/api/registry?id='+c.id+'&image='+k:null
    const date=new Date(c.approvedAt).toISOString()
    return {url:url+'/#claim/'+c.id,chainId:'solana',tokenAddress:c.mint,icon:image('icon'),header:image('header'),description:p.description,revision:c.id,updatedAt:date,...(q.feed==='cto'?{claimDate:date}:{}),links:[...(p.social?[{type:'twitter',url:p.social}]:[]),...(p.website?[{label:'Website',url:p.website}]:[])]}
   }))
  }
  return send(all.flatMap(db=>db.claims.map(status)).sort((a,b)=>b.at-a.at))
 }
 demand(req.method==='POST'&&req.headers.origin==='https://'+domain&&req.headers['content-type']==='application/json','Use the same origin')
 const b=req.body,account=address(b.account)
 if(b.action==='prepare'||b.action==='publish'){
  const p=manifest(b.profile),{mint}=p,id=hash(p),mirror=b.mirror===true
  demand(Buffer.byteLength(JSON.stringify(p))<=archiveLimit,'Reduce artwork size')
  await checkMint(mint,call)
  const text=memoText(mint,id,mirror)
  if(b.action==='prepare'){
   const db=await snapshot(store,mint,now,call)
   demand(!isOpen(db.claims.at(-1)),'A vote is already open for this mint')
   demand(!db.claims.some(c=>c.id===id),'Already published')
   return send({id,network,...await prepare(account,text,call)})
  }
  const slot=await receipt(b.tx,account,text,call)
  let fresh=false
  const db=await update(store,mint,async db=>{
   fresh=false
   if(db.claims.some(c=>c.id===id&&c.tx===b.tx))return false
   await settle(db,now(),call)
   demand(!isOpen(db.claims.at(-1)),'A vote is already open for this mint')
   demand(!db.claims.some(c=>c.id===id||c.slot>=slot),'Create a fresh proposal after the previous round')
   if(!await store.save(profileKey(id),p))await profile(store,id)
   begin(db,{mint,id,tx:b.tx,slot,account,at:now(),mirror})
   fresh=true
   return true
  })
  if(fresh){
   try{await schedule(db.claims.at(-1),now)}
   catch{console.error('OTR scheduling failed. Read-triggered checks remain enabled.',mint)}
  }
  if(mirror&&fresh){
   let result
   try{result=await archive({...db.claims.at(-1),profile:p},await turboClient(store))}catch{result={state:'unconfirmed'}}
   try{await store.save('archives/'+id,result)}catch{}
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
 if(action!=='withdraw')e.proof=await holder(account,original,call)
 let closed=false
 const db=await update(store,mint,async db=>{
  closed=false
  const c=db.claims.find(c=>c.id===id)
  if(c.ballots[account]?.signature===signature)return false
  const at=now()
  verify(e,domain,at)
  await settle(db,at,call)
  if(!isOpen(c)&&!(db.active===id&&action==='flag')){closed=true;return false}
  const old=c.ballots[account]
  demand(!old||time>old.time,'Stale vote')
  demand(!old||old.action!==action||old.invalid,'Already recorded')
  demand(action!=='withdraw'||old&&old.action!=='withdraw','No ballot to withdraw')
  if(old&&action!=='withdraw'&&old.action==='withdraw')demand(at-old.at>=10000,'Wait ten seconds before signing again')
  admit(db,c,{...e,at})
  if(isOpen(c)&&c.ready&&at>=c.ready)await settle(db,at,call)
  return true
 })
 demand(!closed,'Voting has closed')
 return send({ok:true,seq:db.log.length,status:status(db.claims.find(c=>c.id===id))})
 }catch(e){
  return res.status(e.conflict?409:e.public?400:503).json({error:e.public?e.message.slice(0,130):'Request unavailable. Refresh and retry.'})
 }
 }
}
export default createHandler()
