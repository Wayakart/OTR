import {Keypair} from '@solana/web3.js'
import bs58 from 'bs58'
import {Readable} from 'node:stream'
import {createHash,createHmac} from 'node:crypto'
import {turboRecipient} from './payment.mjs'
import {cluster} from './cluster.mjs'
import {demand} from './chain.mjs'
export const archiveLimit=100000
const endpoint='https://turbo.ardrive.io'
async function request(path,body){
 const response=await fetch(endpoint+path,{signal:AbortSignal.timeout(8000),redirect:'error',
  ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
 if(!response.ok)throw Error('Turbo request failed')
 return response.json()
}
async function signer({get,put},paidId){
 const key='private/otr-archive-signer.json',opts={access:'private'}
 let file=await get(key,{...opts,useCache:false})
 if(!file||file.statusCode===404){
  const pair=Keypair.generate()
  try{await put(key,JSON.stringify([...pair.secretKey]),{...opts,addRandomSuffix:false,allowOverwrite:false})}
  catch(e){if(!/already exists|precondition/i.test(e.message))throw e}
  file=await get(key,{...opts,useCache:false})
 }
 const secret=Uint8Array.from(await new Response(file.stream).json())
 // A paid proposal cannot consume another proposal's credits. Never send SOL to these keys.
 return paidId?Keypair.fromSeed(createHmac('sha256',secret).update('otr-storage-v1:'+paidId).digest()):Keypair.fromSecretKey(secret)
}
async function turboClient(pair){
 const {TurboFactory,HexSolanaSigner}=await import('@ardrive/turbo-sdk')
 return TurboFactory.authenticated({signer:new HexSolanaSigner(bs58.encode(pair.secretKey)),token:'solana'})
}
async function free(turbo,size,items=[size]){
 if(items.some(n=>n>105*1024))return false
 if(typeof turbo.getFreeStatus==='function'){
  const {bytesRemaining}=await turbo.getFreeStatus()
  if(bytesRemaining!=null)return Number(bytesRemaining)>=size+1024*items.length
 }
 const costs=await turbo.getUploadCosts({bytes:items})
 return costs.length===items.length&&costs.every(c=>String(c.winc)==='0')
}
const maxLamports=1000000n
function credits(data){
 const n=data?.winc
 demand((typeof n==='string'||Number.isSafeInteger(n))&&/^[0-9]{1,32}$/.test(String(n)),
  'Turbo returned an invalid credit quote. No transaction sent.')
 return BigInt(n)
}
// Both endpoints return winc. Only the payment endpoint takes lamports.
// Check the actual amount against a second live quote, including provider fees.
export async function storageLamports(items,read=request){
 const [info,...prices]=await Promise.all([read('/v1/info'),...items.map(size=>read('/v1/price/bytes/'+size))])
 demand(info?.addresses?.solana===turboRecipient,'Turbo’s SOL recipient does not match the approved address. No transaction sent.')
 const needed=prices.reduce((sum,p)=>sum+credits(p),0n)
 if(needed===0n)return 0
 let amount=maxLamports
 for(let step=0;step<4;step++){
  const available=credits(await read('/v1/price/solana/'+amount))
  demand(available>0n,'Turbo returned no SOL conversion rate. No transaction sent.')
  if(step>0&&available>=needed)return Number(amount)
  amount=(amount*needed+available-1n)/available
  demand(amount<=maxLamports,'Storage exceeds the 0.001 SOL limit. Reduce the artwork size and review again.')
 }
 demand(false,'The SOL conversion rate changed during review. Check the fee again. No transaction sent.')
}
export async function quote(store,id,items,client=turboClient){
 const total=items.reduce((a,b)=>a+b,0)
 // Use the shared signer's actual allowance. Never fund an entire profile
 // when the same uploader has already confirmed it fits for free.
 if(items.every(n=>n<=105*1024)){
  const turbo=await client(await signer(store))
  if(await free(turbo,total,items))return null
 }
 demand(cluster()==='mainnet','Devnet accepts only free uploads. Use smaller images or omit artwork.')
 const lamports=await storageLamports(items)
 demand(lamports>0,'Cannot confirm a free upload. No transaction sent.')
 return {lamports,recipient:turboRecipient,destination:(await signer(store,id)).publicKey.toBase58()}
}
async function item(claim,turbo,raw,role,type){
 if(!claim.payment&&!await free(turbo,raw.length))return {state:'quota'}
 const tags=Object.entries({'Content-Type':type,'App-Name':'OpenTokenRegistry','Mint':claim.mint,'OTR-Digest':claim.id,'OTR-Role':role,'Solana-Receipt':claim.tx}).map(([name,value])=>({name,value}))
 const receipt=await turbo.uploadFile({fileStreamFactory:()=>Readable.from([raw]),fileSizeFactory:()=>raw.length,dataItemOpts:{tags},signal:AbortSignal.timeout(25000)})
 if(!/^[\w-]{43}$/.test(receipt.id)||!/^\d+$/.test(String(receipt.winc))||(!claim.payment&&String(receipt.winc)!=='0'))throw Error('Invalid archive receipt')
 return {state:'accepted',id:receipt.id,receipt}
}
export async function archive(claim,turbo){
 const raw=Buffer.from(JSON.stringify(claim.profile))
 if(raw.length>archiveLimit||createHash('sha256').update(raw).digest('hex')!==claim.id)throw Error('Invalid archive')
 return item(claim,turbo,raw,'profile','application/json')
}
export async function upload(store,claim){
 const {id,tx,payment}=claim
 const pair=await signer(store,payment?id:null)
 if(payment){
  demand(cluster()==='mainnet'&&payment.destination===pair.publicKey.toBase58(),'Storage destination mismatch')
  const {creditedTransaction:c}=await request('/v1/account/balance/solana',{tx_id:tx})
  demand(c,'Waiting for storage credit')
  demand(c.transactionId===tx&&c.destinationAddress===payment.destination&&Number(c.transactionQuantity)===payment.lamports,
   'Storage credit mismatch. Voting has not started.')
 }
 const turbo=await turboClient(pair)
 const media={}
 await Promise.all(Object.entries(claim.assets||{}).map(async ([role,raw])=>{
  const key='art-receipts/'+id+'/'+tx+'/'+role
  const prior=await store.read(key)
  if(prior){media[role]=prior.data;return}
  const result=await item(claim,turbo,raw,role,claim.profile[role].type)
  demand(result.state==='accepted','Artwork upload unavailable. Retry without signing again.')
  media[role]=await store.save(key,result)?result:(await store.read(key)).data
 }))
 return {...await archive(claim,turbo),media}
}
// Serialize retries across functions. A crashed upload can be resumed after its lease.
export async function ensureArchive(store,claim,send=upload){
 const key='receipts/'+claim.id+'/'+claim.tx
 const old=await store.read(key)
 if(old?.data.state==='accepted')return old.data
 demand(!old?.data.until||old.data.until<Date.now(),'Waiting for Arweave')
 const lease={state:'uploading',until:Date.now()+120000}
 demand(await store.save(key,lease,old?.etag),'Waiting for Arweave')
 const lock=await store.read(key)
 demand(lock?.data.until===lease.until,'Waiting for Arweave')
 try{
  const result=await send(store,claim)
  demand(result.state==='accepted'&&/^[\w-]{43}$/.test(result.id),'Arweave upload unavailable. Voting has not started. Retry this receipt without signing again.')
  demand(await store.save(key,result,lock.etag),'Waiting for Arweave')
  return result
 }catch(e){
  await store.save(key,{state:'retry'},lock.etag).catch(()=>{})
  if(e.public)throw e
  demand(false,'Arweave upload unconfirmed. Voting has not started. Retry this receipt without signing again.')
 }
}
