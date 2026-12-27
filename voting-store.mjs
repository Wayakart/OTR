import {createHash} from 'node:crypto'
import {cluster} from './cluster.mjs'
import {demand} from './chain.mjs'
import {rules,finalize} from './protocol.mjs'

// Earlier devnet trials allowed a wallet to hold multiple 24-hour slots.
// Preserve original deadlines and evidence when closing stale, unqualified trials.
export function migratePilot(data,now,cluster){
 const c=data.claims.at(-1)
 if(cluster==='devnet'&&c&&!c.closed&&!c.ready&&c.expires-c.at===86400000&&now>=c.at+rules.expiry){
  c.legacyExpires=c.expires
  c.expires=c.at+rules.expiry
  finalize(data,c,now)
 }
 return data
}
const registryKey=k=>k.startsWith('mints/')||k.startsWith('profiles/')
const initialized=new Map()
export async function durableStore(blob,url,secret){
 if(!/^https:\/\/otr-votes\.[a-z0-9-]+\.workers\.dev$/.test(url)||!secret)throw Error('Invalid voting service configuration')
 const network=cluster()
 async function call(op,fields={}){
  const response=await fetch(url+'/'+network,{method:'POST',redirect:'error',cache:'no-store',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+secret},
   signal:AbortSignal.timeout(14000),body:JSON.stringify({op,...fields})})
  if(!response.ok)throw Error('Voting service unavailable')
  const value=await response.json()
  if(value?.error)demand(false,value.error)
  return value
 }
 // Only import the small original pilot, never merge snapshots after cutover.
 if(!initialized.has(network))initialized.set(network,(async()=>{
  if(await call('ready'))return
  const entries=[]
  for(const mint of await blob.mints()){
   const key='mints/'+mint, {data}=await blob.read(key)
   if(data.mint!==mint)throw Error('Unexpected mint')
   entries.push([key,migratePilot(data,Date.now(),network)])
   for(const c of data.claims){
    const profile='profiles/'+c.id,p=(await blob.read(profile)).data
    if(createHash('sha256').update(JSON.stringify(p)).digest('hex')!==c.id)throw Error('Invalid profile during migration')
    entries.push([profile,p])
   }
  }
  if(!await call('import',{entries}))throw Error('Failed to import voting records')
 })().catch(e=>{initialized.delete(network);throw e}))
 await initialized.get(network)
 return {...blob,backend:'cloudflare',
  read:key=>registryKey(key)?call('read',{key}):blob.read(key),
  save:(key,data,etag)=>registryKey(key)?call('save',{key,data,etag}):blob.save(key,data,etag),
  mints:()=>call('mints'),
  capacity:(wallet,mint,id)=>call('capacity',{wallet,mint,id}),
  reserve:(wallet,mint,id)=>call('reserve',{wallet,mint,id})}
}

// Transitional Blob deployments use a shared conditional-write lease. Never
// fall back to Blob if the configured Cloudflare service is unavailable.
export function pilotStore(blob,clock=Date.now){
 async function check(wallet,mint,id,reserve){
  for(let i=0;i<7;i++){
   const key='pilot-slots',old=await blob.read(key),now=clock()
   const slots=[]
   for(const name of await blob.mints()){
    const c=(await blob.read('mints/'+name))?.data?.claims.at(-1)
    if(c&&!c.closed&&c.expires>now)slots.push({wallet:c.account,mint:name,id:c.id,until:c.expires})
   }
   for(const lease of old?.data||[]){
    if(lease.until<=now||slots.some(s=>s.mint===lease.mint))continue
    const db=await blob.read('mints/'+lease.mint)
    if(!db?.data.claims.some(c=>c.id===lease.id))slots.push(lease)
   }
   const own=slots.find(s=>s.wallet===wallet&&s.mint===mint&&s.id===id)
   demand(!slots.some(s=>s.wallet===wallet&&s!==own),'This wallet already has an open proposal.')
   demand(!slots.some(s=>s.mint===mint&&s!==own),'A proposal is already open for this token.')
   if(!reserve)return {limit:5,used:slots.length,next:slots.length?Math.min(...slots.map(s=>s.until)):null}
   demand(own||slots.length<5,'All five slots are occupied. Please try later.')
   if(own&&own.until>now+120000)return true
   const leases=(old?.data||[]).filter(s=>s.until>now&&s.mint!==mint)
   if(await blob.save(key,[...leases,{mint,wallet,id,until:now+240000}],old?.etag))return true
  }
  demand(false,'Proposal slots changed. Retry the same receipt.')
 }
 return {...blob,backend:'blob',capacity:(...args)=>check(...args,false),reserve:(...args)=>check(...args,true)}
}
