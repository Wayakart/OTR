import {DurableObject} from 'cloudflare:workers'
import {operation} from './registry.mjs'

// Only a digest of a 256-bit random Vercel secret is public.
const fingerprint='29e078da402d1eca2c25b4f89a7b26ec77024ddf22993d5cfcf7640f25337afc'
export default {
 async fetch(req,env){
  const url=new URL(req.url)
  if(req.method==='GET'&&url.pathname==='/health')return Response.json({service:'otr-votes',version:1})
  if(req.method!=='POST'||!['/devnet','/mainnet'].includes(url.pathname))return new Response(null,{status:404})
  const key=req.headers.get('Authorization')||''
  if(!/^Bearer [a-f0-9]{64}$/.test(key))return new Response(null,{status:401})
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key.slice(7)))
  const hex=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
  if(hex!==fingerprint)return new Response(null,{status:403})
  return env.VOTES.get(env.VOTES.idFromName(url.pathname)).fetch(req)
 }
}
export class VotingRegistry extends DurableObject {
 async fetch(req){
  const body=await req.json()
  const storage=this.ctx.storage
  const result=storage.transactionSync(()=>operation((q,...args)=>storage.sql.exec(q,...args).toArray(),body,Date.now()))
  return Response.json(result,{headers:{'Cache-Control':'no-store'}})
 }
}
