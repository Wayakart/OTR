import {Keypair} from '@solana/web3.js'
import bs58 from 'bs58'
import {Readable} from 'node:stream'
import {createHash} from 'node:crypto'
export const archiveLimit=100000
export async function turboClient({get,put}){
 const {TurboFactory,HexSolanaSigner}=await import('@ardrive/turbo-sdk')
 // Separate, permanently unfunded storage signer. Never expose or use as a payer.
 const key='private/otr-archive-signer.json',opts={access:'private'}
 const file=await get(key,{...opts,useCache:false})
 let secret
 if(!file){
  secret=Keypair.generate().secretKey
  await put(key,JSON.stringify([...secret]),{...opts,addRandomSuffix:false,allowOverwrite:false})
 }else secret=Uint8Array.from(await new Response(file.stream).json())
 return TurboFactory.authenticated({signer:new HexSolanaSigner(bs58.encode(secret)),token:'solana'})
}
export async function archive(claim,turbo){
 const raw=Buffer.from(JSON.stringify(claim.profile))
 if(raw.length>archiveLimit||createHash('sha256').update(raw).digest('hex')!==claim.id)throw Error('Invalid archive')
 const [{winc}]=await turbo.getUploadCosts({bytes:[raw.length]})
 if(typeof turbo.getFreeStatus!=='function'&&String(winc)!=='0')return {state:'quota'}
 if(typeof turbo.getFreeStatus==='function'){
  const {bytesRemaining}=await turbo.getFreeStatus()
  if(bytesRemaining===null?String(winc)!=='0':!(Number(bytesRemaining)>=raw.length+1024))return {state:'quota'}
 }
 const tags=Object.entries({'Content-Type':'application/json','App-Name':'OpenTokenRegistry','Mint':claim.mint,'OTR-Digest':claim.id,'Solana-Receipt':claim.tx}).map(([name,value])=>({name,value}))
 const receipt=await turbo.uploadFile({fileStreamFactory:()=>Readable.from([raw]),fileSizeFactory:()=>raw.length,dataItemOpts:{tags},signal:AbortSignal.timeout(14000)})
 if(!/^[\w-]{43}$/.test(receipt.id)||String(receipt.winc)!=='0')throw Error('Invalid archive receipt')
 return {state:'accepted',id:receipt.id,receipt}
}
