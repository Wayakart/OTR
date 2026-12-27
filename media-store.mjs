import {createHash} from 'node:crypto'
import {chunkSize,roles} from './media.mjs'
import {demand} from './chain.mjs'
const sha=raw=>createHash('sha256').update(raw).digest('hex')
const key=(id,k,i)=>'media/'+id+'/'+k+'/'+i
export async function part(store,id,p,{role,index,data}){
 demand(roles.includes(role)&&p[role]?.sha256,'Invalid artwork')
 const d=p[role],left=d.bytes-index*chunkSize
 demand(Number.isSafeInteger(index)&&index>=0&&left>0&&typeof data==='string','Invalid part')
 const raw=Buffer.from(data,'base64')
 demand(raw.length===Math.min(chunkSize,left)&&raw.toString('base64')===data&&sha(raw)===d.parts[index],'Incomplete image')
 const name=key(id,role,index)
 if(!await store.save(name,data))demand((await store.read(name))?.data===data,'Different image already submitted')
}
async function bytes(store,id,k,d){
 const parts=[]
 for(let i=0;i*chunkSize<d.bytes;i++){
  const data=(await store.read(key(id,k,i)))?.data
  demand(data,'Resume the artwork upload from the original browser.')
  parts.push(Buffer.from(data,'base64'))
 }
 const raw=Buffer.concat(parts)
 demand(raw.length===d.bytes&&sha(raw)===d.sha256,'Image digest mismatch')
 return raw
}
export async function prepareMedia(store,id,p){
 const assets={}
 for(const k of roles){
  const d=p[k]
  if(!d?.sha256)continue
  const raw=await bytes(store,id,k,d)
  const {default:sharp}=await import('sharp')
  const image=sharp(raw,{limitInputPixels:2200000,failOn:'warning'})
  const m=await image.metadata()
  demand('image/'+m.format===d.type&&m.width===d.width&&(m.pageHeight||m.height)===d.height&&
   (d.motion||(m.pages||1)===1),'Invalid artwork dimensions or animation')
  const poster=await image.webp({quality:85}).toBuffer()
  if(d.motion)await store.save(key(id,k,'still'),poster.toString('base64'))
  assets[k]=raw
 }
 return assets
}
export async function serve(store,res,id,k,d,original){
 const still=d.motion&&!original
 const raw=still?Buffer.from((await store.read(key(id,k,'still'))).data,'base64'):await bytes(store,id,k,d)
 res.setHeader('Content-Type',still?'image/webp':d.type)
 res.setHeader('Content-Length',String(raw.length))
 res.setHeader('X-Content-Type-Options','nosniff')
 res.status(200)
 for(let i=0;i<raw.length;i+=65536)res.write(raw.subarray(i,i+65536))
 return res.end()
}
