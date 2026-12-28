import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {admit,begin,finalize,status,manifest,tally,rules,checkedVotes} from './protocol.mjs'
import {verify,receipt,memoText,network,observations,heldAt,recheckSince,rpc} from './chain.mjs'

// Deterministic offline replay. Receipts, admission timestamps and RPC observations
// must be audited separately. An omitted ballot cannot be detected from one relay.
export function replay(record,domain,asOf=Date.now(),checks){
 const {id,profile,mint,slot,account,mirror,tx,at,evidence}=record
 assert.equal(profile.mint,mint)
 assert.equal(createHash('sha256').update(JSON.stringify(manifest(profile))).digest('hex'),id)
 assert.ok(record.holdMs===undefined||record.holdMs===rules.hold)
 const db={claims:[],log:[]},c=begin(db,{id,mint,slot,account,mirror,tx,at,holdMs:record.holdMs})
 let last=at
 for(const e of evidence){
  assert.ok(e.at>=last&&e.at<=asOf);last=e.at
  if(e.action==='check'){
   if(c.holdMs){
    checks?.set(e,checkedVotes(c,e.at))
    finalize(db,c,e.at,{holdings:e.holdings})
    continue
   }
   assert.ok(c.ready&&e.at>=c.ready&&!c.closed)
   finalize(db,c,e.at,{slots:e.slots,lost:e.lost})
  }else{
   verify(e,domain,e.at)
   if(e.proof){
    assert.ok(e.proof.observed>=slot)
    if(c.holdMs)assert.ok(Number.isSafeInteger(e.proof.asOf)&&e.proof.asOf<=e.at&&Number.isSafeInteger(e.proof.since))
    if(e.proof.prior)assert.ok(e.proof.priorTx)
   }
   admit(db,c,e)
  }
 }
 if(!c.closed&&asOf>=c.expires&&(!c.ready||c.ready>c.expires))finalize(db,c,asOf)
 return {...status(c),clusters:tally(c).clusters}
}
// Check every balance observation and recompute group evidence from public RPC.
// Reuses repeated historic requests. Missing archival history is an error.
export async function verifyChain(record,domain,source=rpc){
 const checks=new Map(),computed=replay(record,domain,Date.now(),checks)
 const cache=new Map()
 let next=0
 const call=async(...args)=>{
  const key=JSON.stringify(args)
  if(!cache.has(key)){
   const wait=source===rpc?Math.max(0,next-Date.now()):0
   next=Date.now()+wait+950
   cache.set(key,new Promise(r=>setTimeout(r,wait)).then(()=>source(...args)))
  }
  return cache.get(key)
 }
 const slot=await receipt(record.tx,record.account,memoText(record.mint,record.id,record.mirror),call,record.payment)
 assert.equal(slot,record.slot)
 const latest=new Map()
 for(const e of record.evidence){
  if(e.action==='check'){
   const active=[...latest.values()].filter(v=>v&&!v.invalid&&v.action!=='withdraw')
   if(record.holdMs){
    const voters=checks.get(e)
    assert.equal(e.holdings.length,voters.length)
    for(const [i,v] of voters.entries()){
     const h=e.holdings[i]
     assert.equal(h.account,v.account)
     assert.ok(h.slot>=v.proof.observed)
     assert.equal(h.since,await recheckSince(v,record.mint,h.slot,e.at,call))
     if(h.since===null)latest.set(v.account,{...v,invalid:true})
    }
    continue
   }
   assert.equal(e.slots.length,Math.ceil(active.length/100))
   const lost=[]
   for(const [i,v] of active.entries()){
    const snapshot=e.slots[Math.floor(i/100)]
    assert.ok(snapshot>=v.proof.observed)
    if(!await heldAt(v.proof.token,v.account,record.mint,snapshot,call)){
     lost.push(v.account);latest.set(v.account,{...v,invalid:true})
    }
   }
   assert.deepEqual(lost,e.lost)
  }else{
   if(e.action!=='withdraw'){
    const {token,observed}=e.proof
    const found=await observations(e.account,record,token,observed,call,e.proof.asOf)
    assert.deepEqual(found,e.proof)
    assert.ok(await heldAt(token,e.account,record.mint,observed,call))
   }
   latest.set(e.account,e)
  }
 }
 return computed
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [file,domain,option]=process.argv.slice(2)
 if(!file||!domain)throw Error('Usage: node replay.mjs evidence.json expected-host [--memo|--chain]')
 const record=JSON.parse(readFileSync(file,'utf8'))
 const result=replay(record,domain)
 if(option==='--chain')await verifyChain(record,domain)
 if(option==='--memo'){
  const slot=await receipt(record.tx,record.account,memoText(record.mint,record.id,record.mirror),rpc,record.payment)
  assert.equal(slot,record.slot)
 }
 console.log(JSON.stringify({network,checkedChain:option==='--chain',checkedMemo:['--memo','--chain'].includes(option),...result},null,2))
}
