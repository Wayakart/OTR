import {PublicKey,Transaction,TransactionInstruction} from '@solana/web3.js'
import {createHash} from 'node:crypto'
import nacl from 'tweetnacl'
import bs58 from 'bs58'
import reviews from '../reviews.json' with {type:'json'}
import {manifest,message,resolve} from '../protocol.mjs'
const memo='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'
const hash=p=>createHash('sha256').update(JSON.stringify(p)).digest('hex')
function requireThat(ok,msg){if(!ok)throw Error(msg)}
async function rpc(method,...params){
 const r=await fetch(process.env.SOLANA_RPC_URL||'https://api.mainnet-beta.solana.com',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:1,jsonrpc:'2.0',method,params}),signal:AbortSignal.timeout(9000)})
 requireThat(r.ok,'Solana RPC unavailable. Retry later.')
 const j=await r.json()
 requireThat(!j.error,'Unable to confirm on Solana. Retry later.')
 return j.result
}
const checkMint=async m=>{
 requireThat(typeof m==='string'&&new PublicKey(m).toBase58()===m,'Invalid mint')
 const a=(await rpc('getAccountInfo',m,{encoding:'jsonParsed',commitment:'finalized'})).value
 requireThat(a?.data?.parsed?.type==='mint'&&['spl-token','spl-token-2022'].includes(a.data.program),'No SPL mint found')
 return {decimals:a.data.parsed.info.decimals,metadata:a.data.parsed.info.extensions?.find(e=>e.extension==='tokenMetadata')?.state?.name||''}
}
export function verify(e,domain,now){
 requireThat(['endorse','withdraw','flag'].includes(e.action)&&e.domain===domain&&Number.isSafeInteger(e.time)&&Math.abs(now-e.time)<300000,'Invalid or expired action')
 requireThat(nacl.sign.detached.verify(Buffer.from(message(e)),bs58.decode(e.signature),new PublicKey(e.account).toBytes()),'Invalid signature')
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const send=x=>res.status(200).json(x)
 try{
 const domain=req.headers.host, q=req.query
 if(req.method==='GET')res.setHeader('Access-Control-Allow-Origin','*')
 if(req.method==='GET'&&q.check)return send(await checkMint(q.check))
 const {get,put}=await import('@vercel/blob')
 const path='registry-v1.json', options={access:'private'}
 const blob=await get(path,{...options,useCache:false})
 const db=blob?await new Response(blob.stream).json():{claims:[],events:[]}
 const rows=[...new Set(db.claims.map(c=>c.mint))].flatMap(m=>resolve(db.claims.filter(c=>c.mint===m),db.events.filter(e=>e.mint===m),reviews))
 if(req.method==='GET'){
  if(q.feed)return send(rows.filter(r=>r.status==='active').reverse().map(r=>{
   const p=db.claims.find(c=>c.id===r.id).profile
   return {url:'https://'+domain+'/#claim/'+r.id,chainId:'solana',tokenAddress:r.mint,icon:p.icon||null,header:p.header||null,description:p.description,links:[...(p.social?[{type:'twitter',url:p.social}]:[]),...(p.website?[{label:'Website',url:p.website}]:[])]}
  }))
  if(q.id){
   const c=db.claims.find(c=>c.id===q.id)
   requireThat(c,'Proposal not found')
   return send({...c,...rows.find(r=>r.id===q.id),evidence:db.events.filter(e=>e.mint===c.mint)})
  }
  return send(rows.filter(r=>!q.mint||r.mint===q.mint).reverse())
 }
 requireThat(req.method==='POST'&&req.headers.origin==='https://'+domain&&req.headers['content-type']==='application/json','Use the same origin')
 const b=req.body, now=Date.now(),account=new PublicKey(b.account).toBase58()
 requireThat(account===b.account,'Invalid wallet')
 if(b.action==='prepare'||b.action==='publish'){
  const profile=manifest(b.profile),{mint}=profile,id=hash(profile)
  await checkMint(mint)
  requireThat(!db.claims.some(c=>c.id===id),'Already submitted')
  const text='OTR:1:CLAIM:'+mint+':'+id
  if(b.action==='prepare'){
   const blockhash=(await rpc('getLatestBlockhash',{commitment:'confirmed'})).value.blockhash
   const tx=new Transaction({feePayer:new PublicKey(account),recentBlockhash:blockhash}).add(new TransactionInstruction({programId:new PublicKey(memo),keys:[],data:Buffer.from(text)}))
   const raw=tx.serialize({requireAllSignatures:false}).toString('base64')
   const sim=await rpc('simulateTransaction',raw,{encoding:'base64',commitment:'confirmed'})
   requireThat(!sim.value.err,'Simulation failed. Check fee balance.')
   return send({blockhash,id})
  }
  requireThat(typeof b.tx==='string'&&bs58.decode(b.tx).length===64,'Invalid receipt')
  const tx=await rpc('getTransaction',b.tx,{encoding:'json',commitment:'finalized',maxSupportedTransactionVersion:0})
  requireThat(tx,'Waiting for finality')
  const msg=tx.transaction.message,i=msg.instructions[0]
  requireThat(!tx.meta.err&&msg.accountKeys[0]===account&&msg.instructions.length===1&&msg.accountKeys[i.programIdIndex]===memo&&i.accounts.length===0&&Buffer.from(bs58.decode(i.data)).toString()===text,'Invalid memo')
  db.claims.push({mint,id,profile,tx:b.tx,account,at:now})
 }else{
  const {action,id,time,signature}=b,c=db.claims.find(c=>c.id===id)
  requireThat(c&&typeof signature==='string'&&signature.length<=90,'Invalid evidence')
  const e={account,mint:c.mint,id,time,signature,domain,action,at:now}
  verify(e,domain,now)
  const last=db.events.findLast(v=>v.mint===e.mint&&v.account===account&&((action==='flag')===(v.action==='flag')))
  requireThat(!last||last.time<time&&now-last.at>10000,'Duplicate or too frequent')
  if(action==='endorse'){
   const tokens=await rpc('getTokenAccountsByOwner',account,{mint:c.mint},{encoding:'jsonParsed',commitment:'finalized'})
   requireThat(tokens.value.some(t=>BigInt(t.account.data.parsed.info.tokenAmount.amount)>0n),'No current balance for this mint')
  }
  db.events.push(e)
 }
 const data=JSON.stringify(db)
 requireThat(Buffer.byteLength(data)<3500000,'Pilot capacity reached')
 await put(path,data,{...options,addRandomSuffix:false,contentType:'application/json',...(blob?{allowOverwrite:true,ifMatch:blob.blob.etag}:{})})
 return send({ok:true})
 }catch(e){res.status(400).json({error:e.name==='Error'?e.message.slice(0,130):'Request unavailable. Refresh and retry.'})}
}
