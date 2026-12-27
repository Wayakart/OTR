import {descriptor,chunkSize,roles} from './media.mjs'
const hash=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),i=>i.toString(16).padStart(2,'0')).join('')
export async function convert(role,file){
 if(!file)return null
 if(file.size>10000000||!['image/jpeg','image/png','image/gif','image/webp'].includes(file.type))throw Error('Choose JPEG, PNG, WebP or GIF up to 10 MB.')
 const logo=role==='icon'
 const sig=new Uint8Array(await file.slice(0,24).arrayBuffer())
 const motion=file.type==='image/gif'||(file.type==='image/webp'&&String.fromCharCode(...sig.slice(12,16))==='VP8X'&&!!(sig[20]&2))
 const bitmap=await createImageBitmap(file)
 let {width,height}=bitmap,blob=file
 try{
  if(!motion){
   const c=document.createElement('canvas')
   c.width=width=logo?1000:2048
   c.height=height=logo?1000:683
   const scale=Math.max(width/bitmap.width,height/bitmap.height)
   c.getContext('2d').drawImage(bitmap,(width-bitmap.width*scale)/2,(height-bitmap.height*scale)/2,bitmap.width*scale,bitmap.height*scale)
   for(const q of [.9,.8,.7,.55,.4,.25]){
    blob=await new Promise(resolve=>c.toBlob(resolve,'image/webp',q))
    if(blob?.type!=='image/webp')throw Error('This browser cannot export WebP.')
    if(blob.size<=(logo?1000000:2000000))break
   }
   if(blob.size>(logo?1000000:2000000))throw Error('The compressed image exceeds the limit. Try simpler artwork.')
  }
 }finally{bitmap.close()}
 const parts=[]
 for(let i=0;i<blob.size;i+=chunkSize)parts.push(await hash(blob.slice(i,i+chunkSize)))
 const info=descriptor(role,{width,height,type:blob.type,bytes:blob.size,motion,sha256:parts.length===1?parts[0]:await hash(blob),parts})
 return {info,blob}
}
// Keep the originals outside localStorage so a 5 MB animation survives a reload.
async function cache(key,value){
 const db=await new Promise((resolve,reject)=>{
  const r=indexedDB.open('otr-upload',1)
  r.onupgradeneeded=()=>r.result.createObjectStore('files')
  r.onsuccess=()=>resolve(r.result)
  r.onerror=()=>reject(r.error)
 })
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('files',value===undefined?'readonly':'readwrite'),s=tx.objectStore('files')
  const op=value===undefined?s.get(key):value===null?s.delete(key):s.put(value,key)
  tx.oncomplete=()=>resolve(op.result)
  tx.onabort=()=>reject(tx.error)
 })}finally{db.close()}
}
export const saveArt=(id,files)=>cache(id,files)
export const clearArt=id=>cache(id,null)
export async function sendArt(id,payload,get,done){
 if(!roles.some(k=>payload.profile[k]?.sha256))return
 const files=await cache(id)
 for(const role of roles){
  const d=payload.profile[role]
  if(!d?.sha256)continue
  const file=files?.[role]
  if(!file)throw Error('Missing artwork. Resume in the browser used to sign.')
  for(let index=0;index<d.parts.length;index++){
   const key=role+index
   if(done.has(key))continue
   const data=await new Promise((resolve,reject)=>{
    const r=new FileReader()
    r.onerror=()=>reject(r.error)
    r.onload=()=>resolve(r.result.split(',')[1])
    r.readAsDataURL(file.slice(index*chunkSize,(index+1)*chunkSize))
   })
   await get('',{...payload,action:'part',role,index,data})
   done.add(key)
  }
 }
}
