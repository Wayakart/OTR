import {pilotStore,durableStore} from './voting-store.mjs'
import {cluster} from './cluster.mjs'
export async function storage(){
 const prefix='otr-v2/'+cluster()+'/'
 const {get,put,list}=await import('@vercel/blob')
 const opts={access:'private'}
 async function read(key){
  const b=await get(prefix+key+'.json',{...opts,useCache:false,headers:{'Accept-Encoding':'identity'}})
  if(!b||b.statusCode===404)return null
  if(!b.blob?.etag||!b.stream)throw Error('Missing storage metadata')
  return {data:await new Response(b.stream).json(),etag:b.blob.etag}
 }
 async function save(key,data,etag){
  try{
   await put(prefix+key+'.json',JSON.stringify(data),{...opts,addRandomSuffix:false,contentType:'application/json',allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})})
   return true
  }catch(e){
   if(/ETag mismatch|Precondition failed|already exists|condition.*failed/i.test(e.message)||e.name==='BlobPreconditionFailedError')return false
   throw e
  }
 }
 async function mints(){
  const names=new Set(),path=prefix+'mints/'
  let cursor
  do{
   const page=await list({prefix:path,cursor})
   for(const b of page.blobs)names.add(b.pathname.slice(path.length,-5))
   cursor=page.hasMore?page.cursor:null
  }while(cursor)
  return [...names].sort()
 }
 const blob={read,save,mints,get,put}
 const url=process.env.OTR_VOTES_URL
 if(url)return durableStore(blob,url,process.env.OTR_VOTES_SECRET)
 return pilotStore(blob)
}
export async function update(store,mint,fn){
 for(let i=0;i<7;i++){
  const key='mints/'+mint,old=await store.read(key)
  const db=old?.data||{mint,claims:[],active:null,log:[]}
  const n=db.log.length,head=db.claims.at(-1),ready=head?.ready,checks=head?.history.length
  const dirty=await fn(db)
  const changed=dirty||head?.ready!==ready||head?.history.length!==checks
  if((!changed&&db.log.length===n)||await store.save(key,db,old?.etag))return db
  await new Promise(r=>setTimeout(r,30*(i+1)+Math.random()*90))
 }
 throw Object.assign(Error('Concurrent votes. Retry your signed request.'),{public:true,conflict:true})
}

// One in-flight ballot write per mint per handler. Vercel may run many
// handlers, so the storage version check is still required on every commit.
export function ballotWriter(){
 const queues=new Map()
 async function drain(mint,pending){
  while(pending.length){
   const batch=pending.splice(0,64)
   try{
    const db=await update(batch[0].store,mint,async db=>{
     let changed=false
     for(const item of batch){
      // Validate each operation again on every conditional write retry.
      // Only pre-mutation ballot rejections are recoverable within a batch.
      item.error=null
      try{if(await item.apply(db))changed=true}
      catch(e){if(!e.ballotRejection)throw e;item.error=e}
     }
     return changed
    })
    for(const item of batch)item.error?item.reject(item.error):item.resolve(db)
   }catch(e){for(const item of batch)item.reject(e)}
  }
  queues.delete(mint)
 }
 return (store,mint,apply)=>new Promise((resolve,reject)=>{
  const item={store,apply,resolve,reject}
  const pending=queues.get(mint)
  if(pending){pending.push(item);return}
  const queue=[item]
  queues.set(mint,queue)
  setTimeout(()=>drain(mint,queue),15)
 })
}
