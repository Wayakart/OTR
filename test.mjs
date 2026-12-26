import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve,message,manifest} from './protocol.mjs'
import {verify} from './api/registry.js'
import nacl from 'tweetnacl'
import bs58 from 'bs58'
const c=[{mint:'demo',id:'a',at:0}],h={},r={a:{safeUntil:9e6,holders:h}}
const events=Array.from({length:10},(_,i)=>{
 h[i]={prior:i<5,validUntil:9e6,group:'g'+i}
 return {id:'a',at:1000,account:String(i),action:'endorse'}
})
test('late votes wait five minutes after quorum',()=>{
 const late=[...events.slice(0,9),{...events[9],at:2e6}]
 assert.equal(resolve(c,late,r,2e6)[0].status,'pending')
 assert.equal(resolve(c,late,r,23e5)[0].status,'active')
})
test('review, time, withdrawal and clustering',()=>{
 assert.equal(resolve(c,events,{},1e6)[0].verified,0)
 assert.equal(resolve(c,events,r,899999)[0].status,'pending')
 assert.equal(resolve(c,events,r,900000)[0].status,'active')
 assert.equal(resolve(c,[...events,{...events[0],action:'withdraw'}],r,1e6)[0].verified,9)
 const copy=structuredClone(r);copy.a.holders[1].group='g0'
 assert.equal(resolve(c,events,copy,1e6)[0].verified,9)
})
test('unsafe website rejected',()=>assert.throws(()=>manifest({mint:'x',name:'x',description:'x',website:'javascript:alert(1)'})))
test('signed actions bind content, origin and freshness',()=>{
 const k=nacl.sign.keyPair(),e={account:bs58.encode(k.publicKey),action:'endorse',mint:'m',id:'a',domain:'example.org',time:1000}
 e.signature=bs58.encode(nacl.sign.detached(Buffer.from(message(e)),k.secretKey))
 verify(e,e.domain,1000)
 for(const change of [{id:'b'},{domain:'other'},{action:'flag'},{mint:'z'}])assert.throws(()=>verify({...e,...change},e.domain,1000))
 assert.throws(()=>verify(e,e.domain,999999))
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
test('two qualified contenders with no majority stay contested',()=>{
 const second={id:'b',at:0,mint:'demo'},holders={}
 const rival=events.map((e,i)=>{const account='other'+i;holders[account]={group:account,validUntil:9e6,prior:true};return {...e,id:'b',account}})
 const out=resolve([...c,second],[...events,...rival],{...r,b:{holders,safeUntil:9e6}},1e6)
 assert.deepEqual(out.map(x=>x.status),['contested','contested'])
})
