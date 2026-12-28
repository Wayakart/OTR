// Example terminal integration. One-shot by default. Use a consistent trusted
// origin. Never promote evidence URLs into terminal metadata.
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile,rename,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {address,network} from './chain.mjs'
import {replay,verifyChain} from './replay.mjs'
import assert from 'node:assert/strict'
export async function collect(origin,mint,previous={seq:0},get,strict=false){
 const {host,protocol}=new URL(origin)
 assert.equal(protocol,'https:')
 address(mint)
 assert.equal((await get('/api/registry?config=1')).network,network)
 const events=await get('/v1/events?mint='+mint+'&after='+previous.seq)
 assert.ok(Array.isArray(events))
 const next={...previous,mint,network},records=[]
 for(const e of events){
  assert.equal(e.mint,mint)
  assert.equal(e.seq,next.seq+1)
  assert.match(e.id,/^[a-f0-9]{64}$/)
  if(e.kind==='approved')next.approved=e.id
  if(['replaced','quarantined'].includes(e.kind)&&e.id===next.approved)next.approved=null
  next.seq=e.seq
 }
 const rows=await get('/v1/solana/'+mint)
 assert.ok(Array.isArray(rows))
 next.pending=rows.filter(r=>r.status==='pending').map(({id,verified,waiting,ready,nextEligibility})=>({id,verified,waiting,ready,nextEligibility}))
 const live=rows.filter(r=>r.status==='active')
 assert.equal(live.length,next.approved?1:0)
 assert.equal(live[0]?.id,next.approved||undefined)
 next.profile=null
 for(const r of rows){
  if(!['active','pending','submitted'].includes(r.status)&&!events.some(e=>e.id===r.id))continue
  assert.match(r.id,/^[a-f0-9]{64}$/)
  const record=await get('/api/registry?id='+r.id)
  assert.equal(record.id,r.id);assert.equal(record.mint,mint)
  if(r.status==='active'){
   const checked=strict?await verifyChain(record,host):replay(record,host)
   assert.equal(checked.status,'active')
   assert.equal(checked.approvedAt,r.approvedAt)
   next.profile={...record.profile,revision:r.id,approvedAt:r.approvedAt}
  }
  records.push(record)
 }
 return {state:next,events,records}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [base,mint,directory,...options]=process.argv.slice(2)
 if(!directory)throw Error('Usage: node indexer.mjs https://host MINT private-directory [--chain]')
 const {origin,host}=new URL(base)
 const root=join(directory,encodeURIComponent(host),network,address(mint))
 const get=async path=>{
  const r=await fetch(origin+path+(path.includes('?')?'&':'?')+'network='+network,{redirect:'error',signal:AbortSignal.timeout(60000)})
  if(!r.ok)throw Error('HTTP '+r.status)
  return r.json()
 }
 await mkdir(join(root,'untrusted'),{recursive:true,mode:0o700})
 const dest=join(root,'terminal.json')
 let previous
 try{previous=JSON.parse(await readFile(dest,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
 const {state,events,records}=await collect(origin,mint,previous,get,options.includes('--chain'))
 for(const r of records)await writeFile(join(root,'untrusted',r.id+'.json'),JSON.stringify(r))
 for(const e of events)await writeFile(join(root,'event-'+e.seq+'.json'),JSON.stringify(e))
 const temp=dest+'.'+process.pid
 await writeFile(temp,JSON.stringify(state,null,2))
 await rename(temp,dest)
 console.log(JSON.stringify({mint,events:events.length,seq:state.seq,active:state.approved||null,pending:state.pending.length}))
}
