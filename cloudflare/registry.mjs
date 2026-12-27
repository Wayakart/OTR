// A single serializable transaction across the five pilot slots per Solana network.
// Chunk JSON for SQLite row limits. Only rewrite chunks that changed.
export function operation(sql,b,now){
 sql('CREATE TABLE IF NOT EXISTS heads (name TEXT PRIMARY KEY, version INTEGER NOT NULL, length INTEGER NOT NULL)')
 sql('CREATE TABLE IF NOT EXISTS chunks (name TEXT, part INTEGER, data TEXT NOT NULL, PRIMARY KEY(name, part))')
 sql('CREATE TABLE IF NOT EXISTS slots (mint TEXT PRIMARY KEY, wallet TEXT NOT NULL, proposal TEXT NOT NULL, until_ms INTEGER NOT NULL)')
 const {op,key,data,etag}=b
 const first=(q,...args)=>sql(q,...args)[0]
 const meta=k=>first('SELECT * FROM heads WHERE name=?',k)
 const write=(k,d,version)=>{
  const text=JSON.stringify(d)
  let part=0
  for(let i=0;i<text.length;){
   let end=Math.min(i+128000,text.length)
   if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]))end--
   sql('INSERT INTO chunks VALUES(?,?,?) ON CONFLICT(name,part) DO UPDATE SET data=excluded.data WHERE data<>excluded.data',k,part++,text.slice(i,end))
   i=end
  }
  sql('DELETE FROM chunks WHERE name=? AND part>=?',k,part)
  sql('INSERT OR REPLACE INTO heads VALUES(?,?,?)',k,version,part)
 }
 function occupy(c){
  const existing=first('SELECT * FROM slots WHERE mint=? OR wallet=?',c.mint,c.account)
  if(existing){
   if(existing.mint!==c.mint||existing.wallet!==c.account||existing.proposal!==c.id)
    return {error:existing.wallet===c.account?'This wallet already has an open proposal.':'A proposal is already open for this token.'}
  }else if(first('SELECT COUNT(*) AS n FROM slots').n>=5)return {error:'All five slots are occupied. Please try later.'}
  sql('INSERT OR REPLACE INTO slots VALUES(?,?,?,?)',c.mint,c.account,c.id,Math.max(c.expires,existing?.until_ms||0))
  return true
 }
 const initialized=!!meta('ready')
 if(op==='ready')return initialized
 if(op==='import'){
  if(initialized)return true
  for(const [k,value] of b.entries){
   write(k,value,1)
   if(k.startsWith('mints/')){
    const c=value.claims.at(-1)
    if(c&&!c.closed&&c.expires>now&&occupy(c)!==true)throw Error('Resolve overlapping legacy proposals before import')
   }
  }
  write('ready',true,1)
  return true
 }
 if(!initialized)throw Error('Migration required')
 if(op==='mints')return sql("SELECT name FROM heads WHERE name GLOB 'mints/*' ORDER BY name").map(x=>x.name.slice(6))
 if(op==='read'){
  const h=meta(key)
  if(!h)return null
  const parts=sql('SELECT data FROM chunks WHERE name=? ORDER BY part',key)
  if(parts.length!==h.length)throw Error('Missing registry data')
  return {etag:h.version,data:JSON.parse(parts.map(p=>p.data).join(''))}
 }
 sql('DELETE FROM slots WHERE until_ms<=?',now)
 if(op==='capacity'||op==='reserve'){
  const slots=sql('SELECT * FROM slots ORDER BY until_ms')
  if(b.wallet&&slots.some(x=>x.wallet===b.wallet&&x.proposal!==b.id))return {error:'This wallet already has an open proposal.'}
  if(b.mint&&slots.some(x=>x.mint===b.mint&&x.proposal!==b.id))return {error:'A proposal is already open for this token.'}
  if(op==='reserve')return occupy({account:b.wallet,mint:b.mint,id:b.id,expires:now+240000})
  return {limit:5,used:slots.length,next:slots[0]?.until_ms||null}
 }
 if(op!=='save'||!(/^(mints|profiles)\//.test(key)))throw Error('Unknown operation')
 const h=meta(key)
 if(h?.version!==etag)return false
 if(key.startsWith('mints/')){
  const c=data.claims.at(-1)
  if(c&&!c.closed&&c.expires>now){
   const ok=occupy(c)
   if(ok!==true)return ok
  }else if(c)sql('DELETE FROM slots WHERE mint=? AND proposal=?',c.mint,c.id)
 }
 write(key,data,(h?.version||0)+1)
 return true
}
