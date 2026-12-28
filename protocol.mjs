import {descriptor} from './media.mjs'
export function message({action,mint,id,account,time,domain,network='mainnet'}) {
 return ['Open Token Registry v2',domain,'Solana '+network,'Action '+action,'Mint '+mint,'Proposal SHA256 '+id,'Account '+account,'Issued '+new Date(time).toISOString(),'Submit within five minutes. No spending permission.'].join('\n')
}
export function manifest(p){
 const clean=(x,n)=>{if(typeof x!=='string'||x.length>n||/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(x))throw Error('Invalid field');return x.trim()}
 const url=x=>{if(!x)return '';const u=new URL(clean(x,220));if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!u.hostname.includes('.')||u.hostname.includes(':')||/^[0-9.]+$/.test(u.hostname)||u.hostname.endsWith('.local')||u.hostname.endsWith('.localhost')||u.hostname.includes('xn--'))throw Error('Use HTTPS without credentials');return u.href}
 const asset=(x,k)=>{if(!x)return '';if(typeof x==='object')return descriptor(k,x);if(typeof x!=='string'||x.length>142000||!/^data:image\/webp;base64,UklGR[A-Za-z0-9+/=]+$/.test(x))throw Error('Invalid WebP');return x}
 const data={mint:clean(p.mint,44),name:clean(p.name,48),description:clean(p.description,360),website:url(p.website),social:url(p.social),icon:asset(p.icon,'icon'),header:asset(p.header,'header')}
 if(!data.name||!data.description||!data.social&&!data.website)throw Error('Add a name, description and HTTPS link')
 if(data.social&&!['x.com','www.x.com'].includes(new URL(data.social).hostname))throw Error('Use an x.com URL')
 if(!/^[a-f0-9]{32}$/.test(p.round))throw Error('Invalid round')
 data.round=p.round
 return data
}

// Pure decision rules shared by the collector and independent replay.
export const rules=Object.freeze({min:10,hold:300000,pending:3,flags:3,window:900000,expiry:3600000})
export function groups(votes,modern=false){
 const parent=new Map(votes.map(e=>[e.account,e.account]))
 function root(a){
  while(parent.get(a)!==a){parent.set(a,parent.get(parent.get(a)));a=parent.get(a)}
  return a
 }
 const join=(a,b)=>{if(parent.has(b)){const [x,y]=[root(a),root(b)].sort();parent.set(y,x)}}
 const seen=new Map()
 for(const {account,proof:p} of votes){
  for(const other of p.peers)join(account,other)
  for(const key of ['tx/'+p.tx,'account/'+p.token]){
   if(seen.has(key))join(account,seen.get(key))
   else seen.set(key,account)
  }
 }
 // Require corroboration for a common source, not an exchange withdrawal alone.
 for(const key of ['payer','funder']){
  const last=new Map()
  for(const e of [...votes].sort((a,b)=>a.proof.slot-b.proof.slot)){
   const p=e.proof,source=p[key]
   if(!source)continue
   const bucket=source
   const prev=last.get(bucket)
   if(prev&&p.slot-prev.proof.slot<=(key==='payer'?8:32))join(e.account,prev.account)
   last.set(bucket,e)
  }
 }
 const sets=new Map()
 for(const e of votes){
  const id=root(e.account)
  if(!sets.has(id))sets.set(id,[])
  sets.get(id).push(e)
 }
 return [...sets].map(([group,members])=>({group,accounts:members.map(m=>m.account).sort(),
   prior:members.some(m=>m.proof.prior),flag:members.some(m=>m.action==='flag'&&(modern||m.proof.prior)),
   support:members.some(m=>m.action==='endorse'),priorSupport:members.some(m=>m.action==='endorse'&&m.proof.prior)}))
}
export const isOpen=c=>!!c&&!c.closed
export function tally(c){
 const votes=Object.values(c.ballots).filter(e=>e.action!=='withdraw'&&!e.invalid)
 const eligible=votes.filter(e=>!e.pending)
 const clusters=groups(eligible,!!c.holdMs),ok=clusters.filter(g=>g.support&&!g.flag)
 return {signatures:votes.filter(e=>e.action==='endorse').length,verified:ok.length,
  ...(c.holdMs?{waiting:votes.length-eligible.length,nextEligibility:nextEligibility(c)}:{prior:ok.filter(g=>g.priorSupport).length}),flags:votes.filter(e=>e.action==='flag').length,
  reports:clusters.filter(g=>g.flag).length,clusters}
}
export function waiting(c){
 if(!c.holdMs||c.closed&&c.closed!=='active')return []
 return Object.values(c.ballots).filter(v=>v.pending&&!v.invalid&&(!c.closed||v.action==='flag'))
}
export function nextEligibility(c){
 return waiting(c).reduce((n,v)=>Math.min(n??Infinity,v.eligibleAt),null)
}
export function status(c){
 const {mint,id,at,ready,expires,closed,approvedAt}=c
 const {clusters,...counts}=tally(c)
 return {mint,id,at,ready,expires,approvedAt,holdMs:c.holdMs,...counts,status:closed||(counts.verified>=rules.pending?'pending':'submitted')}
}
export function notify(db,c,kind,at){
 db.log.push({mint:c.mint,id:c.id,seq:db.log.length+1,kind,at})
}
export function refresh(db,c,at,checked=false){
 const t=tally(c)
 if(t.reports>=rules.flags&&(!c.holdMs||checked)){
  if(db.active===c.id)db.active=null
  c.closed='quarantined'
  notify(db,c,'quarantined',at)
  return
 }
 if(!isOpen(c))return
 const qualified=t.verified>=rules.min&&(c.holdMs||t.prior>=5)
 if(!qualified)c.ready=null
 else if(!c.ready)c.ready=Math.max(c.at+rules.window,at)
 const stage=status(c).status
 if(stage!==c.stage){c.stage=stage;notify(db,c,stage,at)}
}
export function begin(db,claim){
 if(isOpen(db.claims.at(-1)))throw Error('A vote is already open for this mint')
 const c={...claim,ballots:{},history:[],stage:'submitted',ready:null,expires:claim.at+rules.expiry}
 db.claims.push(c)
 notify(db,c,'submitted',c.at)
 return c
}
export function admit(db,c,e){
 if(isOpen(c)&&e.at>=c.expires)throw Error('This vote has expired')
 if(c.id!==e.id||c.mint!==e.mint||(!isOpen(c)&&!(c.id===db.active&&e.action==='flag')))throw Error('This vote has closed')
 const old=c.ballots[e.account]
 if(old&&e.time<=old.time)throw Error('Duplicate or outdated vote')
 if(e.action==='withdraw'&&(!old||old.action==='withdraw'))throw Error('No ballot to withdraw')
 if(old?.action===e.action&&!old.invalid)throw Error('Action already recorded')
 if(e.action!=='withdraw'&&!e.proof)throw Error('Missing holder evidence')
 if(c.holdMs&&e.action!=='withdraw'){
  const eligibleAt=e.proof.since+c.holdMs
  if(c.holdMs!==rules.hold||!Number.isSafeInteger(eligibleAt))throw Error('Missing holding time')
  c.ballots[e.account]={...e,eligibleAt,pending:eligibleAt>e.at}
 }else c.ballots[e.account]=e
 c.history.push(e)
 refresh(db,c,e.at)
}
// A check can mature ballots, restart the timer after a sell/rebuy, or
// invalidate a sold position. Never promote a ballot from the clock alone.
export function due(c,at){
 if(!c.holdMs||c.closed&&c.closed!=='active')return false
 const next=nextEligibility(c)
 return !!(next&&next<=at&&(c.closed||next<=c.expires)||
  !c.closed&&c.ready&&c.ready<=at||tally(c).reports>=rules.flags)
}
function settleTimed(db,c,at,check){
 if(c.closed&&c.closed!=='active')return
 if(check){
  if(!due(c,at))throw Error('Unexpected holding check')
  const cutoff=c.closed?at:Math.min(at,c.expires)
  const votes=checkedVotes(c,at)
  if(check.holdings.length!==votes.length)throw Error('Incomplete holding check')
  for(const [i,v] of votes.entries()){
   const h=check.holdings[i]
   if(h.account!==v.account||h.slot<v.proof.observed||!Number.isSafeInteger(h.slot))throw Error('Invalid snapshot')
   if(h.since===null)c.ballots[v.account]={...v,invalid:true,pending:false}
   else{
    const eligibleAt=h.since+c.holdMs
    if(!Number.isSafeInteger(eligibleAt))throw Error('Missing holding time')
    c.ballots[v.account]={...v,eligibleAt,pending:eligibleAt>cutoff}
   }
  }
  c.history.push({action:'check',at,holdings:check.holdings})
  refresh(db,c,cutoff,true)
  if(!c.closed&&c.ready&&c.ready<=cutoff){
   activate(db,c,at)
   return
  }
 }
 if(!c.closed&&at>=c.expires){
  if(!check&&due(c,at))throw Error('Holding check required')
  c.closed='expired';notify(db,c,'expired',at)
 }
}
export function checkedVotes(c,at){
 const votes=Object.values(c.ballots).filter(v=>!v.invalid&&v.action!=='withdraw'&&(!c.closed||v.action==='flag'))
 // During review, only fetch accounts whose timer elapsed. Any check that
 // could publish or quarantine must revalidate all relevant accounts.
 const matured=votes.filter(v=>v.pending&&v.eligibleAt<=at)
 if((!c.closed&&at>=c.at+rules.window)||votes.filter(v=>v.action==='flag').length>=rules.flags)return votes
 return matured
}
export function finalize(db,c,at,check){
 if(c.holdMs)return settleTimed(db,c,at,check)
 if(!isOpen(c))return
 if(at>=c.expires&&(!c.ready||c.ready>c.expires)){
  c.closed='expired';notify(db,c,'expired',at);return
 }
 if(!c.ready||at<c.ready)return
 if(!check)throw Error('Final balance check required')
 c.history.push({action:'check',at,...check})
 for(const account of check.lost){
  const old=c.ballots[account]
  c.ballots[account]={...old,invalid:true}
 }
 refresh(db,c,at)
 if(!c.ready||c.closed){
  if(!c.closed&&at>=c.expires){c.closed='expired';notify(db,c,'expired',at)}
  return
 }
 activate(db,c,at)
}
function activate(db,c,at){
 if(db.active){
  const previous=db.claims.find(v=>v.id===db.active)
  previous.closed='replaced';notify(db,previous,'replaced',at)
 }
 db.active=c.id;c.approvedAt=at;c.closed='active'
 notify(db,c,'approved',at)
}
