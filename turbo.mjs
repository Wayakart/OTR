// ANS-104 v2 single data item for Turbo's Solana endpoint. No target or
// anchor. Cryptography is provided by Node and TweetNaCl, as for ballots.
import {createHash} from 'node:crypto'
import nacl from 'tweetnacl'
import {Readable} from 'node:stream'
const hash=(algorithm,...parts)=>{
 const h=createHash(algorithm)
 for(const part of parts)h.update(part)
 return h.digest()
}
const sha384=(...parts)=>hash('sha384',...parts)
function deepHash(parts){
 let digest=sha384('list'+parts.length)
 for(const part of parts){
  const bytes=Buffer.from(part)
  digest=sha384(digest,sha384(sha384('blob'+bytes.length),sha384(bytes)))
 }
 return digest
}
function uint64(n){
 const out=Buffer.alloc(8)
 out.writeBigUInt64LE(BigInt(n))
 return out
}
// Avro array of UTF-8 string pairs. All encoded lengths are nonnegative.
function length(n){
 let v=n*2
 const bytes=[]
 while(v>=128){bytes.push(128+v%128);v=Math.floor(v/128)}
 return Buffer.from([...bytes,v])
}
function tagsBuffer(tags){
 if(!tags.length)return Buffer.alloc(0)
 const out=[length(tags.length)]
 for(const {name,value} of tags){
  for(const s of [name,value]){
   if(typeof s!=='string')throw Error('Invalid archive tag')
   const bytes=Buffer.from(s)
   out.push(length(bytes.length),bytes)
  }
 }
 const raw=Buffer.concat([...out,Buffer.of(0)])
 if(tags.length>128||raw.length>4096)throw Error('Excess archive tags')
 return raw
}
export function solanaItem(pair,raw,tags){
 const owner=pair.publicKey.toBuffer(),encoded=tagsBuffer(tags)
 const digest=deepHash(['dataitem','1','4',owner,'','',encoded,raw])
 const signature=Buffer.from(nacl.sign.detached(Buffer.from(digest.toString('hex')),pair.secretKey))
 const body=Buffer.concat([Buffer.of(4,0),signature,owner,Buffer.of(0,0),uint64(tags.length),uint64(encoded.length),encoded,raw])
 return {body,id:hash('sha256',signature).toString('base64url')}
}
export function turboClient(pair,send=fetch){
 const address=pair.publicKey.toBase58()
 return {
  async getFreeStatus(){
   const r=await send('https://payment.ardrive.io/v1/account/free?address='+address,{signal:AbortSignal.timeout(8000),redirect:'error'})
   if(!r.ok)throw Error('Cannot verify Turbo allowance')
   const {bytesRemaining}=await r.json()
   if(bytesRemaining===null)return {bytesRemaining:Number.MAX_SAFE_INTEGER}
   if(!Number.isSafeInteger(bytesRemaining)||bytesRemaining<0)throw Error('Invalid Turbo allowance')
   return {bytesRemaining}
  },
  async uploadFile({fileStreamFactory,fileSizeFactory,dataItemOpts,signal}){
   const raw=await Readable.from(fileStreamFactory()).toArray()
   const bytes=Buffer.concat(raw)
   if(bytes.length!==fileSizeFactory())throw Error('Archive size mismatch')
   const {body,id}=solanaItem(pair,bytes,dataItemOpts.tags)
   const r=await send('https://upload.ardrive.io/v1/tx/solana',{method:'POST',redirect:'error',signal,
    headers:{'Content-Type':'application/octet-stream'},body})
   if(!r.ok)throw Error('Turbo upload failed')
   const result=await r.json()
   const receipt={...result.receipt,...result}
   if(receipt.id!==id||result.receipt?.id&&result.receipt.id!==id)throw Error('Turbo receipt does not match signed data')
   return receipt
  }
 }
}
