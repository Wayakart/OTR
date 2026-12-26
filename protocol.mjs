export function message({action,mint,id,account,time,domain}) {
 return ['Open Token Registry v1',domain,'Solana mainnet','Action '+action,'Mint '+mint,'Proposal SHA256 '+id,'Account '+account,'Issued '+new Date(time).toISOString(),'Submit within five minutes. No spending permission.'].join('\n')
}
export function manifest(p){
 const clean=(x,n)=>{if(typeof x!=='string'||x.length>n||/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(x))throw Error('Invalid field');return x.trim()}
 const url=x=>{if(!x)return '';const u=new URL(clean(x,220));if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('Use HTTPS without credentials');return u.href}
 const asset=x=>{if(!x)return '';if(typeof x!=='string'||x.length>142000||!/^data:image\/webp;base64,UklGR[A-Za-z0-9+/=]+$/.test(x))throw Error('Invalid WebP');return x}
 const data={mint:clean(p.mint,44),name:clean(p.name,48),description:clean(p.description,360),website:url(p.website),social:url(p.social),icon:asset(p.icon),header:asset(p.header)}
 if(!data.name||!data.description||!data.social&&!data.website)throw Error('Add a name, description and HTTPS link')
 if(data.social&&!['x.com','www.x.com'].includes(new URL(data.social).hostname))throw Error('Use an x.com URL')
 return data
}
export function resolve(claims,events,review={},now=Date.now()){
 const latest=new Map(),reports=new Map()
 for(const e of events){
  if(e.action==='flag')reports.set(e.id+e.account,e)
  else latest.set(e.account,e)
 }
 const groups=new Map()
 for(const e of latest.values()){
  const check=review[e.id]?.holders?.[e.account]
  if(e.action==='endorse'&&check?.group&&check.validUntil>now)groups.set(check.group,{...e,prior:check.prior===true,checked:check.checked})
 }
 const rows=claims.map(c=>{
  const votes=[...groups.values()].filter(v=>v.id===c.id).sort((a,b)=>a.at-b.at)
  const prior=votes.filter(v=>v.prior),qualified=votes.length>=10&&prior.length>=5
  const ready=qualified?Math.max(c.at+900000,Math.max(votes[9].at,prior[4].at)+300000):null
  return {id:c.id,mint:c.mint,at:c.at,signatures:[...latest.values()].filter(e=>e.id===c.id&&e.action==='endorse').length,flags:[...reports.values()].filter(e=>e.id===c.id).length,verified:votes.length,prior:prior.length,ready,status:votes.length>=3?'pending':'submitted'}
 })
 const contenders=rows.filter(r=>r.verified>=5),total=rows.reduce((n,r)=>n+r.verified,0)
 for(const r of rows){
  const policy=review[r.id]
  const dispute=contenders.length>1
  if(dispute&&r.verified>=5)r.status='contested'
  if(policy?.blocked)r.status='quarantined'
  else if(policy?.safeUntil>now&&r.ready&&now>=r.ready&&(!dispute||(policy.disputeSince&&now>=policy.disputeSince+3600000&&r.verified*3>=total*2)))r.status='active'
 }
 return rows
}
