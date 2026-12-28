import test from 'node:test'
import assert from 'node:assert/strict'
import {message,manifest,groups,rules,begin,admit,status,finalize} from './protocol.mjs'
import {verify,network,memo,memoText,holder} from './chain.mjs'
import {createHandler,scheduleRound} from './api/registry.js'
import {collect} from './indexer.mjs'
import {replay,verifyChain} from './replay.mjs'
import bundle from './devnet-bundle.json' with {type:'json'}
import nacl from 'tweetnacl'
import bs58 from 'bs58'
const min=60000,domain='qa.otr.test'
function open(){
 const db={claims:[],log:[]},c=begin(db,{id:'one',mint:'test',at:0})
 const add=(i,at=1000,action='endorse',extra={})=>admit(db,c,{action,id:c.id,mint:c.mint,at,time:at,account:'w'+i,proof:{peers:[],token:'t'+i,tx:'tx'+i,slot:100*i,prior:i<5,...extra}})
 return {db,c,add}
}
function fill(n=10){
 const o=open()
 for(let i=0;i<n;i++)o.add(i)
 return o
}
test('recorded devnet votes are one group despite varying balances',()=>{
 if(network==='devnet'){
  const r=replay(bundle,domain,Number.MAX_SAFE_INTEGER)
  assert.equal(r.signatures,11);assert.equal(r.verified,1);assert.equal(r.ready,null)
 }
 assert.equal(groups(bundle.evidence).length,1)
})
test('shared exchange alone does not merge distant acquisitions',()=>{
 const {add,c}=open()
 add(1,1,'endorse',{funder:'same'});add(2,2,'endorse',{funder:'same'})
 assert.equal(status(c).verified,2)
})
test('a direct token connection links groups transitively',()=>{
 const {add,c}=open()
 add(0);add(1,2,'endorse',{peers:['w0']});add(2,3,'endorse',{peers:['w1']})
 assert.equal(status(c).verified,1)
})
test('100 wallets with the same acquisition transaction have one vote',()=>{
 const {add,c}=open()
 for(let i=0;i<100;i++)add(i,100,'endorse',{tx:'batch'})
 assert.equal(status(c).verified,1);assert.equal(c.ready,null)
})
test('withdrawal breaks quorum, late quorum is immediately eligible, approval is durable',()=>{
 const {add,db,c}=fill()
 assert.equal(c.ready,15*min);add(0,14*min,'withdraw')
 assert.equal(c.ready,null);add(0,18*min)
 assert.equal(c.ready,18*min)
 finalize(db,c,18*min-1);assert.equal(db.active,undefined)
 finalize(db,c,18*min,{lost:[],slots:[42]})
 assert.equal(db.active,c.id)
 assert.throws(()=>add(0,24*min,'withdraw'))
 const second=begin(db,{id:'two',mint:c.mint,at:25*min})
 assert.equal(db.active,c.id)
 finalize(db,second,second.expires)
 assert.equal(second.closed,'expired');assert.equal(db.active,c.id)
})
test('rechecking at settlement rejects an exited holder',()=>{
 const {c,db}=fill()
 finalize(db,c,15*min,{lost:['w0'],slots:[42]})
 assert.equal(c.ready,null);assert.equal(status(c).verified,9)
})
test('legacy replay: ten new holders cannot substitute for five prior groups',()=>{
 const {c,add}=open()
 for(let i=0;i<10;i++)add(i,1,'endorse',{prior:i<4})
 assert.equal(c.ready,null)
})
test('one hour includes the minimum review and rejects a tenth vote at the deadline',()=>{
 const {c,db,add}=fill(9)
 assert.equal(c.expires,60*min)
 assert.equal(rules.window,15*min)
 finalize(db,c,c.expires-1)
 assert.equal(status(c).status,'pending')
 assert.throws(()=>add(9,c.expires),/expired/)
 finalize(db,c,c.expires)
 assert.equal(status(c).status,'expired')
 assert.equal(db.active,undefined)
})
test('quorum just before expiry can settle even if the balance check is delayed',()=>{
 const {c,db,add}=fill(9)
 add(9,c.expires-1)
 finalize(db,c,c.expires+1000,{lost:[],slots:[42]})
 assert.equal(db.active,c.id)
})
test('one round at a time, expiry reopens the mint',()=>{
 const {c,db}=open()
 const next={id:'next',mint:c.mint,at:rules.expiry}
 assert.throws(()=>begin(db,next))
 finalize(db,c,c.expires)
 assert.equal(begin(db,next).id,'next')
})
test('legacy replay: three independent prior flags quarantine, linked reports only count once',()=>{
 const {c,db,add}=fill()
 finalize(db,c,15*min,{lost:[],slots:[90]})
 for(const i of [0,1,2])add(i,16*min,'flag',{tx:'batch'})
 assert.equal(status(c).reports,1);assert.equal(db.active,c.id)
 add(3,17*min,'flag');add(4,18*min,'flag')
 assert.equal(c.closed,'quarantined');assert.equal(db.active,null)
})
test('signatures bind every field, network, domain and expiry',()=>{
 const k=nacl.sign.keyPair(),e={account:bs58.encode(k.publicKey),action:'endorse',mint:'m',id:'a',domain,network,time:1000}
 e.signature=bs58.encode(nacl.sign.detached(Buffer.from(message(e)),k.secretKey))
 verify(e,domain,1000)
 for(const change of [{id:'b'},{domain:'other'},{network:'other'},{action:'flag'},{mint:'z'},{time:9}])assert.throws(()=>verify({...e,...change},domain,1000))
 assert.throws(()=>verify(e,domain,999999))
})
test('reject invalid links and misleading URLs',()=>{
 for(const website of ['javascript:alert(1)','https://me@example.com','https://127.0.0.1','http://example.com'])
 assert.throws(()=>manifest({round:'0'.repeat(32),mint:'x',name:'x',description:'x',website}))
})
for(const late of [false,true,'fresh'])test(late==='fresh'?'late buyer matures automatically at minute 35 with strict replay':late?'late tenth vote publishes in the same request':'public API lifecycle with synthetic RPC and concurrent writes',async()=>{
 const jobs=[]
 let time=1700000000000,version=0,down=false
 const files=new Map(),keys=Array.from({length:13},()=>nacl.sign.keyPair())
 const accounts=keys.map(k=>bs58.encode(k.publicKey)),mint=accounts.at(-1)
 const store={mints:()=>[mint],read:async key=>structuredClone(files.get(key)),save:async(key,data,tag)=>{
  if(files.get(key)?.etag!==tag)return false
  files.set(key,{data:structuredClone(data),etag:++version});return true
 }}
 const p=manifest({mint,name:'Example',round:'0'.repeat(32),website:'https://example.org',description:'Test'})
 const id=createHash('sha256').update(JSON.stringify(p)).digest('hex')
 const a=i=>({data:{parsed:{info:{mint,owner:accounts[i],tokenAmount:{amount:'1'}}}}})
 const call=async(method,arg)=>{
  const i=accounts.indexOf(arg)
  switch(method){
   case 'getAccountInfo':return {value:{data:{program:'spl-token',parsed:{type:'mint',info:{decimals:6}}}}}
   case 'getTransaction':{
    if(arg.length>64)return {slot:100,meta:{err:null},transaction:{message:{accountKeys:[accounts[11],memo],instructions:[{accounts:[],programIdIndex:1,data:bs58.encode(Buffer.from(memoText(mint,id,true)))}]}}}
    const n=Number(arg.slice(1))
    return {slot:n+1,blockTime:late==='fresh'&&n===9?1700001800:1699999000,meta:{err:null,postTokenBalances:[{accountIndex:1,owner:accounts[n],mint,uiTokenAmount:{amount:'1'}}]},transaction:{message:{accountKeys:[{pubkey:accounts[n]},{pubkey:'t'+n}],instructions:[]}}}
   }
   case 'getTokenAccountsByOwner':return {context:{slot:101},value:i<11?[{pubkey:'t'+i,account:a(i)}]:[]}
   case 'getSignaturesForAddress':return i>=0?[]:[{slot:Number(arg.slice(1))+1,signature:arg}]
   case 'getMultipleAccounts':if(down)throw Error('RPC down');return {context:{slot:200},value:arg.map(t=>a(Number(t.slice(1))))}
   default:throw Error(method)
  }
 }
 let available=false
 const handler=createHandler({open:async()=>store,now:()=>time,call,schedule:async()=>{},sendWake:async(...args)=>jobs.push(args),
  storeProfile:async()=>available?{state:'accepted',id:'a'.repeat(43)}:{state:'retry'}})
 async function invoke(body,query={},expect=200){
  let code,data
  await handler({method:body?'POST':'GET',headers:{host:domain,origin:'https://'+domain,'content-type':'application/json'},body,query},{setHeader(){},status(n){code=n;return this},json(x){data=x}})
  assert.equal(code,expect,JSON.stringify(data));return data
 }
 const publish={action:'publish',account:accounts[11],profile:p,tx:bs58.encode(new Uint8Array(64).fill(1))}
 await invoke({...publish,mirror:false},{},400)
 assert.equal(files.get('mints/'+mint)?.data.claims.length||0,0)
 available=true
 await Promise.all([invoke(publish),invoke(publish)])
 const cards=await invoke(null,{mint,cards:'live'})
 assert.equal(cards[0].name,'Example')
 assert.equal(cards[0].description,'Test')
 assert.ok(!JSON.stringify(cards).includes('example.org'))
 assert.equal((await invoke(null,{mint}))[0].name,undefined)
 assert.equal(files.get('mints/'+mint).data.claims[0].archive.id,'a'.repeat(43))
 await invoke({...publish,action:'prepare',profile:{...p,round:'1'.repeat(32)}},{},400)
 function sign(i,action='endorse'){
  const e={account:accounts[i],domain,id,time,network,mint,action}
  return {...e,signature:bs58.encode(nacl.sign.detached(Buffer.from(message(e)),keys[i].secretKey))}
 }
 await invoke(sign(11),{},400)
 await Promise.all(Array.from({length:late?9:10},(_,i)=>invoke(sign(i))))
 if(late==='fresh'){
  time+=30*min
  const result=await invoke(sign(9))
  assert.equal(result.status.waiting,1)
  assert.equal(result.status.verified,9)
  assert.equal(result.status.nextEligibility,time+5*min)
  assert.equal(jobs.length,1)
  assert.equal(jobs[0][1].mint,mint)
  assert.equal(jobs[0][2].delaySeconds,300)
  time+=5*min-1
  assert.deepEqual(await invoke(null,{feed:'latest'}),[])
  time++
  const {snapshot}=await import('./api/registry.js')
  await snapshot(store,mint,()=>time,call)
  assert.equal(files.get('mints/'+mint).data.active,id)
  const record=await invoke(null,{id})
  assert.equal(record.waiting,0)
  assert.equal(record.approvedAt,time)
  assert.equal((await verifyChain(record,domain,call)).verified,10)
  return
 }
 if(late){
  time+=18*min
  const result=await invoke(sign(9))
  assert.equal(result.status.status,'active')
  assert.equal(result.status.approvedAt,time)
  return
 }
 await invoke(sign(0))
 const [row]=await invoke(null,{mint})
 assert.equal(row.verified,10);assert.equal(row.status,'pending')
 assert.ok(!JSON.stringify(row).includes('example.org'))
 assert.deepEqual(await invoke(null,{feed:'latest'}),[])
 const terminal=previous=>collect('https://'+domain,mint,previous,async path=>{
  const u=new URL(path,'https://'+domain)
  const q=Object.fromEntries(u.searchParams)
  if(u.pathname==='/v1/events')q.events=1
  if(u.pathname.startsWith('/v1/solana/'))q.mint=mint
  return invoke(null,q)
 })
 const waiting=await terminal()
 assert.equal(waiting.state.profile,null);assert.equal(waiting.state.pending.length,1)
 assert.ok(!JSON.stringify(waiting.state).includes('example.org'))
 time+=15*min;down=true
 await invoke(null,{feed:'latest'},503)
 down=false
 const [item]=await invoke(null,{feed:'cto'})
 assert.equal(item.arweaveId,"a".repeat(43));assert.equal(item.revision,id);assert.equal(item.claimDate,new Date(time).toISOString())
 assert.equal(item.links[0].url,'https://example.org/')
 const rec=await invoke(null,{id})
 assert.equal(replay(rec,domain,time).status,'active')
 assert.equal((await verifyChain(rec,domain,call)).status,'active')
 const bad=structuredClone(rec);bad.evidence[0].proof.since-=1000
 await assert.rejects(verifyChain(bad,domain,call))
 const approved=await terminal(waiting.state)
 assert.equal(approved.state.profile.revision,id)
 assert.deepEqual((await terminal(approved.state)).events,[])
 assert.deepEqual((await invoke(null,{mint,events:'1',after:'2'})).map(e=>e.kind),['approved'])
 time+=86400001
 assert.deepEqual(await invoke(null,{feed:'recent-updates'}),[])
 assert.equal((await invoke(null,{feed:'latest'})).length,1)
 for(let i=0;i<3;i++)await invoke(sign(i,'flag'))
 assert.deepEqual(await invoke(null,{feed:'latest'}),[])
 assert.equal((await invoke(null,{events:1})).at(-1).kind,'quarantined')
 const removed=await terminal(approved.state)
 assert.equal(removed.state.profile,null)
 assert.deepEqual(removed.events.map(e=>e.kind),['quarantined'])
})
import {archive} from './archive.mjs'
import {createHash} from 'node:crypto'
import {callout,matches,checkCallouts} from './pump.mjs'
test('Turbo free allowance, denial, tampered manifest and receipt',async()=>{
 const profile={mint:'demo'},id=createHash('sha256').update(JSON.stringify(profile)).digest('hex'),claim={id,profile,mint:'demo',tx:'test'}
 let uploads=0
 const client={getUploadCosts:async()=>[{winc:'9'}],getFreeStatus:async()=>({bytesRemaining:0}),uploadFile:async o=>{uploads++;assert.equal(o.fileSizeFactory(),JSON.stringify(profile).length);return {id:'a'.repeat(43),winc:'0'}}}
 assert.equal((await archive(claim,client)).state,'quota')
 assert.equal(uploads,0)
 client.getFreeStatus=async()=>({bytesRemaining:10000000})
 assert.equal((await archive(claim,client)).state,'accepted')
 await assert.rejects(archive({...claim,id:'other'},client))
 assert.equal(uploads,1)
})
test('Pump lookup cannot award votes or mix up claims',async()=>{
 const c={id:'ab02'.repeat(16),mint:'test',at:100}
 const a={coinMint:'test',thesis:callout(c.id),userId:'a',calloutId:'test',createdAt:105}
 assert.equal(matches(a,c),true)
 assert.equal(matches({...a,createdAt:55},c),false)
 assert.equal(matches({...a,coinMint:'other'},c),false)
 assert.equal(matches({...a,thesis:a.thesis+'notvalid'},c),false)
 assert.equal((await checkCallouts(c,null)).state,'manual')
})

test('simultaneous submissions cannot open two votes on the same mint',async()=>{
 const {update}=await import('./store.mjs')
 let record
 const store={read:async()=>structuredClone(record),save:async(_k,data,etag)=>{
  if(etag!==record?.etag)return false
  record={etag:1,data:structuredClone(data)};return true
 }}
 const results=await Promise.allSettled(['one','two'].map(id=>update(store,'mint',db=>{
  begin(db,{id,mint:'mint',at:0})
  return true
 })))
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 assert.equal(record.data.claims.length,1)
})
test('a replacement is atomic and keeps the old profile up to approval',()=>{
 const {db,c}=fill()
 finalize(db,c,15*min,{slots:[200],lost:[]})
 const next=begin(db,{id:'two',mint:c.mint,at:16*min})
 for(let i=0;i<10;i++){
  const v=c.ballots['w'+i]
  admit(db,next,{...v,id:'two',time:17*min,at:17*min})
 }
 assert.equal(db.active,'one')
 finalize(db,next,31*min,{slots:[301],lost:[]})
 assert.equal(db.active,'two')
 assert.equal(c.closed,'replaced')
 assert.deepEqual(db.log.slice(-2).map(e=>e.kind),['replaced','approved'])
})
test('an unqualified replacement cannot remove an approved profile',()=>{
 const {db,c}=fill()
 finalize(db,c,15*min,{slots:[2],lost:[]})
 const next=begin(db,{id:'two',mint:c.mint,at:16*min})
 for(let i=0;i<3;i++){
  const v=c.ballots['w'+i]
  admit(db,next,{...v,id:'two',action:'flag',time:17*min,at:17*min})
 }
 assert.equal(db.active,'one')
 assert.equal(next.closed,'quarantined')
})
test('a token acquired at or after the memo slot does not count as prior',async()=>{
 const c={mint:'mint',slot:100}
 for(const slot of [99,100,101]){
  const call=async(method,arg)=>{
   if(method==='getTokenAccountsByOwner')return {context:{slot:102},value:[{pubkey:'T',account:{data:{parsed:{info:{mint:c.mint,owner:'W',tokenAmount:{amount:'10'}}}}}}]}
   if(method==='getSignaturesForAddress')return arg==='T'?[{slot,signature:'tx'}]:[]
   if(method==='getTransaction')return {slot,meta:{err:null,postTokenBalances:[{accountIndex:1,mint:c.mint,owner:'W',uiTokenAmount:{amount:'10'}}]},transaction:{message:{accountKeys:[{pubkey:'W'},{pubkey:'T'}]}}}
  }
  assert.equal((await holder('W',c,call)).prior,slot<100)
 }
})
test('saved browser devnet run ends with zero votes after withdrawal',async()=>{
 if(network!=='devnet')return
 const {default:record}=await import('./devnet-flow.json',{with:{type:'json'}})
 const result=replay(record,'localhost',record.evidence.at(-1).at)
 assert.equal(result.verified,0);assert.equal(result.flags,0)
 assert.deepEqual(record.evidence.map(e=>e.action),['endorse','flag','withdraw'])
})

test('background checks at minute 15 and expiry contain no pending links',async()=>{
 const jobs=[]
 await scheduleRound({mint:'demo',at:0,expires:rules.expiry},()=>0,(topic,data,opts)=>jobs.push({topic,data,opts}))
 assert.deepEqual(jobs.map(j=>j.opts.delaySeconds),[900,3600])
 assert.deepEqual(jobs[0].data,{mint:'demo',network})
})

import {formFields} from './form.mjs'
test('proposal input normalizes bare domains and X handles before review',()=>{
 const {values,errors}=formFields({name:' Test ',description:'Test',website:' example.org ',social:'@example'})
 assert.deepEqual(errors,{})
 assert.equal(values.website,'https://example.org/')
 assert.equal(values.social,'https://x.com/example')
 assert.deepEqual(manifest({...values,mint:'mint',round:'a'.repeat(32)}).social,values.social)
})
test('proposal errors identify every bad input and keep optional links optional',()=>{
 const raw={name:'',description:'  ',website:'not a link',social:'example.org'}
 assert.deepEqual(Object.keys(formFields(raw).errors),Object.keys(raw))
 for(const website of ['https://','javascript:alert(1)','https://user@example.com','http://example.com','127.0.0.1','a.com/#bad','example.local','https://xn--x.com','https://example.com:8080'])assert.ok(formFields({...raw,website}).errors.website)
 assert.ok(!formFields({...raw,website:' ',social:'x.com/i/communities/123'}).errors.website)
 assert.ok(formFields({...raw,website:'',social:''}).errors.social)
})

import {storageLamports} from './archive.mjs'
import {turboRecipient} from './payment.mjs'
test('Turbo winc converts to verified whole lamports including fees, with integer rounding',async()=>{
 const paths=[]
 const read=async path=>{
  paths.push(path)
  if(path==='/v1/info')return {addresses:{solana:turboRecipient}}
  if(path.includes('/bytes/'))return {winc:path.endsWith('77668')?'810524073':'477349800'}
  const lamports=BigInt(path.split('/').pop())
  return {winc:String(lamports*(lamports===1000000n?19093n:19048n))}
 }
 const n=await storageLamports([77668,45350],read)
 assert.equal(n,Math.ceil((810524073+477349800)/19048))
 assert.equal(paths.at(-1),'/v1/price/solana/'+n)
 assert.ok(n<1000000)
})
test('reject invalid, underfunded and over-cap SOL quotes and changed recipients',async()=>{
 const price=(needed,rate,recipient=turboRecipient)=>async p=>p==='/v1/info'?{addresses:{solana:recipient}}:{winc:p.includes('/bytes/')?needed:rate}
 assert.equal(await storageLamports([1],price('0','0')),0)
 assert.equal(await storageLamports([1],price('500','500')),1000000)
 await assert.rejects(storageLamports([1],price('501','500')),/0.001 SOL/)
 await assert.rejects(storageLamports([1],price('1','0')),/conversion rate/)
 await assert.rejects(storageLamports([1],price('1','100','other')),/recipient/)
 for(const v of [null,[],1.5,-2,'1e9','',Number.MAX_SAFE_INTEGER+1])await assert.rejects(storageLamports([1],price(v,'1')),/invalid credit/)
})

import {receipt} from './chain.mjs'
import {onCluster} from './cluster.mjs'
import {transaction} from './payment.mjs'
test('accept wallet fee instructions and payer assertion without relaxing either memo or payment',async t=>{
 const env=process.env.VERCEL_ENV
 t.after(()=>{if(env===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=env})
 process.env.VERCEL_ENV='production'
 await onCluster('mainnet',async()=>{
  const key=()=>bs58.encode(nacl.sign.keyPair().publicKey)
  const payer=key(),sig=bs58.encode(new Uint8Array(64).fill(11))
  const pay={recipient:turboRecipient,lamports:68490,destination:key()}
  const m=transaction(payer,key(),'OTR test',pay,'mainnet').compileMessage()
  m.accountKeys=m.accountKeys.map(k=>k.toBase58())
  const budget=m.accountKeys.push('ComputeBudget111111111111111111111111111111')-1
  const check=m.accountKeys.push('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95')-1
  const checkIx={programIdIndex:check,accounts:[0],data:'BgfmmyExie6xFSduhcvZ2rw7Cbow9h1EU6B'}
  m.instructions.unshift(...['Fj2Eoy','3qi1MbrtkR83'].map(data=>({programIdIndex:budget,data,accounts:[]})))
  m.instructions.push(checkIx)
  const verify=(instructions=m.instructions,payment=pay,text='OTR test')=>receipt(sig,payer,text,async()=>({slot:42,meta:{err:null},transaction:{signatures:[sig],message:{...m,instructions}}}),payment)
  assert.equal(await verify(),42)
  for(const change of [{lamports:68491},{destination:key()}])await assert.rejects(verify(undefined,{...pay,...change}))
  await assert.rejects(verify(undefined,pay,'other memo'))
  const a=m.instructions
  for(const bad of [[...a,a[2]],[a[0],...a],a.slice(0,4),[...a.slice(0,-1),{...checkIx,accounts:[1]}],[...a.slice(0,-1),{...checkIx,data:'1'}],[...a.slice(0,-1),{...checkIx,programIdIndex:99}]])await assert.rejects(verify(bad))
 })
})

import {quote} from './archive.mjs'
test('confirmed allowance covers the complete test profile without a SOL transfer',async t=>{
 const env=process.env.VERCEL_ENV
 t.after(()=>{if(env===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=env})
 process.env.VERCEL_ENV='production'
 let data
 const store={get:async()=>data?{stream:new Response(data).body}:null,put:async(k,d)=>{data=d}}
 const client=async()=>({getFreeStatus:async()=>({bytesRemaining:10485760})})
 assert.equal(await onCluster('mainnet',()=>quote(store,'profile',[674,77666,45346],client)),null)
 await assert.rejects(onCluster('devnet',()=>quote(store,'profile',[674,77666,45346],async()=>({getFreeStatus:async()=>({bytesRemaining:70000})}))),/only free/)
})

import {turnstile} from './turnstile.mjs'
test('Turnstile binds retries to the exact proposal, network, origin and account',async()=>{
 const used=new Set()
 const gate=turnstile('test','public',async(url,{body})=>{
  assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify')
  const token=body.get('response'),success=!used.has(token)
  used.add(token)
  return Response.json({success,hostname:domain,action:'proposal'})
 })
 const b={account:'a',id:'1'.repeat(64),purpose:'proposal',token:'once'}
 const proof=await gate.issue(b,domain,network,1)
 await assert.rejects(gate.issue(b,domain,network,1))
 await assert.rejects(gate.issue({...b,token:'new',purpose:'flag',time:1},domain,network,1))
 await assert.rejects(gate.issue({...b,token:'another'},'wrong.test',network,1))
 const check=(change={},host=domain,net=network)=>gate.check({...b,action:'proposal',proof,...change},host,net,9999999)
 check();check()
 for(const change of [{id:'2'.repeat(64)},{account:'other'},{proof:null}])assert.throws(()=>check(change))
 assert.throws(()=>check({},'other'))
 assert.throws(()=>check({},domain,'other'))
})
test('Turnstile rejects unchecked writes before storage, while config stays public',async()=>{
 const gate=turnstile('test','public',async()=>Response.json({success:true,hostname:domain,action:'endorse'}))
 let opens=0
 const handler=createHandler({gate,open:async()=>{opens++;throw Error('stop')}})
 const id='1'.repeat(64),account=bs58.encode(nacl.sign.keyPair().publicKey)
 const base={id,account,time:Date.now()}
 async function invoke(body){
  let code,data
  await handler({method:body?'POST':'GET',headers:{host:domain,origin:'https://'+domain,'content-type':'application/json'},body,query:{config:'1'}},{setHeader(){},status(n){code=n;return this},json(x){data=x}})
  return {code,data}
 }
 assert.equal((await invoke()).data.turnstile,'public')
 for(const action of ['endorse','flag','withdraw','prepare','publish','part']){
  const profile={mint:account,round:'2'.repeat(32),name:'Test',website:'https://example.org',description:'Test'}
  assert.match((await invoke({...base,action,profile})).data.error,/Verification required/)
 }
 const {proof}=(await invoke({...base,action:'challenge',token:'ok',purpose:'endorse'})).data
 const vote={...base,proof,action:'endorse'}
 for(const change of [{action:'flag'},{action:'withdraw'},{time:base.time+1},{id:'2'.repeat(64)}])
  assert.equal((await invoke({...vote,...change})).code,400)
 assert.equal(opens,0)
 gate.check(vote,domain,network,base.time)
 assert.throws(()=>gate.check(vote,domain,network,base.time+300000))
 await invoke(vote)
 assert.equal(opens,1)
})

import {heldSince} from './chain.mjs'
import {due,checkedVotes} from './protocol.mjs'
function timedRound(){
 const db={claims:[],log:[]},c=begin(db,{id:'round',mint:'mint',holdMs:rules.hold,at:0})
 const add=(i,at,since,action='endorse')=>admit(db,c,{account:'w'+i,id:c.id,mint:c.mint,time:at,at,action,
  proof:{since,observed:1,peers:[],token:'t'+i,tx:'tx'+i,slot:i+1}})
 const check=(at,changes={})=>finalize(db,c,at,{holdings:checkedVotes(c,at).map(v=>({
  account:v.account,slot:200,since:v.account in changes?changes[v.account]:v.proof.since}))})
 return {db,c,add,check}
}
test('ten fresh holders wait five minutes and still respect the review window',()=>{
 const {db,c,add,check}=timedRound()
 for(let i=0;i<10;i++)add(i,min,min)
 assert.equal(status(c).verified,0)
 assert.equal(status(c).waiting,10)
 assert.equal(due(c,6*min-1),false)
 check(6*min)
 assert.equal(status(c).verified,10)
 assert.equal(c.ready,15*min)
 assert.equal(db.active,undefined)
 check(15*min,{w1:13*min,w2:null})
 assert.equal(status(c).verified,8)
 assert.equal(status(c).waiting,1)
 assert.equal(c.ready,null)
 add(2,16*min,16*min)
 check(18*min,{w1:13*min})
 assert.equal(status(c).verified,9)
 check(21*min,{w1:13*min})
 assert.equal(db.active,c.id)
})
test('pending flags can be withdrawn, mature automatically, and quarantine after approval',()=>{
 const {db,c,add,check}=timedRound()
 for(let i=0;i<10;i++)add(i,1,-5*min)
 check(15*min)
 for(let i=10;i<13;i++)add(i,16*min,16*min,'flag')
 assert.equal(status(c).reports,0)
 assert.equal(db.active,c.id)
 check(21*min)
 assert.equal(c.closed,'quarantined')
 assert.equal(db.active,null)
 const other=timedRound()
 other.add(1,1,0,'flag')
 other.add(1,2,0,'withdraw')
 assert.equal(status(other.c).waiting,0)
 assert.equal(due(other.c,6*min),false)
})
test('a delayed job may settle on-time eligibility but never extend the deadline',()=>{
 for(const delta of [0,1]){
  const {db,c,add,check}=timedRound()
  for(let i=0;i<10;i++)add(i,56*min,55*min+delta)
  if(delta)finalize(db,c,61*min)
  else check(61*min)
  assert.equal(c.closed,delta?'expired':'active')
 }
})
test('history retains partial sells, resets on rebuy and fails closed on missing evidence',async()=>{
 const amounts=[0,10,6,0,4]
 const call=async(method,sig)=>{
  if(method==='getSignaturesForAddress')return amounts.slice(1).map((_,i)=>({slot:i+1,signature:i+1})).reverse()
  const balances=i=>[{accountIndex:0,owner:'W',mint:'M',uiTokenAmount:{amount:String(amounts[i])}}]
  return {slot:sig,blockTime:1000+sig*30,meta:{preTokenBalances:balances(sig-1),postTokenBalances:balances(sig)},transaction:{message:{accountKeys:[{pubkey:'T'}]}}}
 }
 const since=()=>heldSince('T','W','M',5,1150000,call)
 assert.equal(await since(),1120000)
 amounts.pop()
 assert.equal(await since(),null)
 amounts.pop()
 assert.equal(await since(),1030000)
 await assert.rejects(heldSince('T','W','M',5,1150000,async()=>[]))
})

test('unchanged history reuses evidence, while a newer purchase restarts eligibility',async()=>{
 const {recheckSince}=await import('./chain.mjs')
 const v={account:'W',proof:{token:'T',latest:'first',since:1000000}}
 let latest='first',reads=0
 const call=async method=>{
  if(method==='getSignaturesForAddress')return [{slot:5,signature:latest}]
  reads++
  return {slot:5,blockTime:1300,meta:{preTokenBalances:[],postTokenBalances:[{accountIndex:0,owner:'W',mint:'M',uiTokenAmount:{amount:'1'}}]},transaction:{message:{accountKeys:[{pubkey:'T'}]}}}
 }
 assert.equal(await recheckSince(v,'M',6,1320000,call),1000000)
 assert.equal(reads,0)
 latest='rebuy'
 assert.equal(await recheckSince(v,'M',6,1320000,call),1300000)
 assert.equal(reads,1)
})

import {solanaItem,turboClient} from './turbo.mjs'
import {Keypair} from '@solana/web3.js'
test('Turbo Solana item matches the previous SDK reference bytes and ID',()=>{
 const pair=Keypair.fromSeed(new Uint8Array(32).fill(9))
 const tags=[{name:'Content-Type',value:'application/json'},{name:'OTR-Role',value:'profile'}]
 const {body,id}=solanaItem(pair,Buffer.from('OTR test'),tags)
 assert.equal(id,'Lojt3Kgq0wH6bdFZX8_78dmRMH25pDByl6qSjf1gDa8')
 assert.equal(createHash('sha256').update(body).digest('hex'),'81b3fd3c1f81c0260a1a960f81982b9361c1d6e43fdd16e6bfec1c2a67220201')
})
test('Turbo rejects mismatched receipts and malformed allowances',async()=>{
 const client=turboClient(Keypair.generate(),async()=>Response.json({id:'wrong',bytesRemaining:-1}))
 await assert.rejects(client.getFreeStatus(),/Invalid Turbo allowance/)
 await assert.rejects(client.uploadFile({fileStreamFactory:()=>[Buffer.from('test')],fileSizeFactory:()=>4,dataItemOpts:{tags:[]}}),/receipt does not match/)
})
