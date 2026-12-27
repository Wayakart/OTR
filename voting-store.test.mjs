import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {operation} from './cloudflare/registry.mjs'
import {pilotStore} from './voting-store.mjs'
function setup(){
 const db=new DatabaseSync(':memory:')
 return (op,fields={},now=1)=>{
  db.exec('BEGIN')
  try{
   const r=operation((sql,...args)=>db.prepare(sql).all(...args),{op,...fields},now)
   db.exec('COMMIT')
   return r
  }catch(e){db.exec('ROLLBACK');throw e}
 }
}
const input=i=>({wallet:'wallet'+i,mint:'mint'+i,id:'id'+i})
const round=i=>({mint:'mint'+i,claims:[{...input(i),account:'wallet'+i,expires:3600001}]})
test('SQLite enforces one slot per wallet and mint, five total, with retry and release',()=>{
 const run=setup()
 assert.equal(run('ready'),false)
 run('import',{entries:[]})
 for(let i=0;i<5;i++)assert.equal(run('reserve',input(i)),true)
 assert.equal(run('reserve',input(0)),true)
 assert.match(run('reserve',{...input(7),wallet:'wallet0'}).error,/wallet/)
 assert.match(run('reserve',{...input(6),mint:'mint4'}).error,/token/)
 assert.match(run('reserve',input(5)).error,/five/)
 assert.equal(run('capacity').used,5)
 const data=round(0),key='mints/mint0'
 assert.equal(run('save',{key,data}),true)
 assert.equal(run('save',{key,data}),false)
 assert.equal(run('capacity',{},240002).used,1)
 data.claims[0].closed='active'
 assert.equal(run('save',{key,data,etag:1},240003),true)
 assert.equal(run('capacity',{},240004).used,0)
})
test('SQLite import is idempotent, preserves Unicode, version checks and old ballots',()=>{
 const run=setup(),data=round(1),key='mints/mint1'
 data.history=['🟢'.repeat(85000)]
 run('import',{entries:[[key,data]]})
 run('import',{entries:[]})
 assert.deepEqual(run('read',{key}),{data,etag:1})
 assert.deepEqual(run('mints'),['mint1'])
 assert.match(run('save',{key:'mints/mint2',data:{claims:[{...round(2).claims[0],account:'wallet1'}]}}).error,/wallet/)
 assert.equal(run('capacity',{},3600001).used,0)
})
test('transitional store protects the fifth slot across concurrent requests',async()=>{
 const files=new Map()
 const blob={mints:async()=>[],read:async key=>files.get(key),save:async(key,data,etag)=>{
  if(files.get(key)?.etag!==etag)return false
  files.set(key,{data,etag:(etag||0)+1});return true
 }}
 const store=pilotStore(blob,()=>1)
 const reserve=i=>store.reserve('wallet'+i,'mint'+i,'id'+i)
 for(let i=0;i<4;i++)await reserve(i)
 const results=await Promise.allSettled([reserve(4),reserve(5)])
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
 await assert.rejects(store.reserve('wallet1','mint9','id9'),/wallet/)
 assert.equal((await store.capacity()).used,5)
})

import {migratePilot} from './voting-store.mjs'
test('legacy devnet imports retain ballots and release duplicate slots exactly once',()=>{
 const run=setup(),entries=[]
 for(let i=0;i<3;i++){
  const data=round(i),c=data.claims[0]
  Object.assign(c,{account:'same',at:0,expires:86400000,ready:null,history:[{signature:'saved'}]})
  data.log=[]
  migratePilot(data,3700000,'mainnet')
  assert.equal(c.expires,86400000)
  migratePilot(data,3700000,'devnet')
  migratePilot(data,3700001,'devnet')
  assert.equal(data.log.length,1)
  assert.equal(c.legacyExpires,86400000)
  assert.equal(c.closed,'expired')
  entries.push(['mints/'+data.mint,data])
 }
 run('import',{entries},3700000)
 assert.equal(run('capacity',{},3700000).used,0)
 assert.equal(run('read',{key:'mints/mint2'}).data.claims[0].history[0].signature,'saved')
})

import {cluster,onCluster} from './cluster.mjs'
import registry,{scheduleRound} from './api/registry.js'
import {durableStore} from './voting-store.mjs'
test('web defaults, preview restrictions and invalid network rejection',async t=>{
 const before=process.env.VERCEL_ENV
 t.after(()=>{if(before===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=before})
 async function config(network){
  return registry({method:'GET',headers:{host:'test'},query:{config:'1',network}},
    {setHeader(){},status(code){return {json:data=>({code,...data})}}})
 }
 process.env.VERCEL_ENV='production'
 assert.equal((await config()).network,'mainnet')
 assert.equal((await config('devnet')).network,'devnet')
 for(const n of ['','bad',['devnet','mainnet']])assert.equal((await config(n)).code,400)
 process.env.VERCEL_ENV='preview'
 assert.equal((await config()).network,'devnet')
 assert.equal((await config('mainnet')).code,400)
})
test('concurrent network requests isolate Cloudflare startup, reads and delayed jobs',async t=>{
 const before=process.env.VERCEL_ENV
 t.after(()=>{if(before===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=before})
 process.env.VERCEL_ENV='production'
 const starts=[]
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  await new Promise(r=>setImmediate(r))
  const op=JSON.parse(opts.body).op
  const name=new URL(url).pathname.slice(1)
  if(op==='ready')starts.push(name)
  return Response.json(op==='ready'?true:name)
 })
 await Promise.all(['mainnet','devnet','devnet','mainnet'].map(name=>onCluster(name,async()=>{
  const store=await durableStore({},'https://otr-votes.example.workers.dev','test')
  assert.equal(await store.mints(),name)
  assert.equal(cluster(),name)
  const jobs=[]
  await scheduleRound({mint:'test',at:0,expires:3600000},()=>0,async(_,data)=>jobs.push(data.network))
  assert.deepEqual(jobs,[name,name])
 })))
 assert.deepEqual(starts.sort(),['devnet','mainnet'])
})
