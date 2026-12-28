import {Transaction,Connection,Keypair,PublicKey,sendAndConfirmTransaction,SystemProgram} from '@solana/web3.js'
import {MINT_SIZE,TOKEN_PROGRAM_ID,createInitializeMintInstruction,createAssociatedTokenAccountInstruction,getAssociatedTokenAddressSync,createMintToInstruction} from '@solana/spl-token'
import {network} from './chain.mjs'
import nacl from 'tweetnacl'
import handler from './api/registry.js'
import fs from 'node:fs'
import {chromium} from 'playwright-core'
import runtime from '@sparticuz/chromium'
import assert from 'node:assert/strict'
assert.equal(network,'devnet')
assert.ok(!process.env.SOLANA_DEVNET_RPC_URL,'QA requires public devnet')
assert.ok(process.env.OTR_TEST_KEYFILE,'Set OTR_TEST_KEYFILE to a disposable devnet keypair path outside the checkout')
const payer=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(process.env.OTR_TEST_KEYFILE,'utf8'))))
fs.mkdirSync('qa-output',{recursive:true})
const rpc='https://api.devnet.solana.com'
process.env.SOLANA_RPC_URL=rpc
const c=new Connection(rpc,'finalized')
assert.equal(await c.getGenesisHash(),'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG')
const balance=await c.getBalance(payer.publicKey)
console.log('TEST BALANCE',balance)
assert(balance>8000000)
const wallet=Keypair.generate(),mint=Keypair.generate(),m=mint.publicKey,M=m.toBase58(),ata=getAssociatedTokenAddressSync(m,wallet.publicKey)
const issue=new Transaction().add(SystemProgram.createAccount({fromPubkey:payer.publicKey,newAccountPubkey:m,lamports:await c.getMinimumBalanceForRentExemption(MINT_SIZE),space:MINT_SIZE,programId:TOKEN_PROGRAM_ID}),createInitializeMintInstruction(m,0,payer.publicKey,null),createAssociatedTokenAccountInstruction(payer.publicKey,ata,wallet.publicKey,m),createMintToInstruction(m,ata,payer.publicKey,1))
const minted=await c.sendTransaction(issue,[payer,mint])
console.log('MINT',M,minted)
for(let i=0;i<40&&!await c.getAccountInfo(m);i++)await new Promise(r=>setTimeout(r,900))
assert.equal((await c.getTokenAccountBalance(ata)).value.amount,'1')
const b=await chromium.launch({args:runtime.args,executablePath:await runtime.executablePath(),headless:true})
const p=await b.newPage({viewport:{width:1240,height:860}})
p.setDefaultTimeout(12000)
await p.context().grantPermissions(['clipboard-read','clipboard-write'])
let current=payer,sig,proof=[],frames=[]
const shot=async label=>{
 await p.waitForTimeout(350)
 const jpg=await p.screenshot({type:'jpeg',quality:76})
 const name='capture-'+frames.length
 fs.writeFileSync('qa-output/'+name+'.jpg',jpg)
 frames.push({name,label,time:Date.now()})
 console.log('PASS',label)
}
try{
await p.exposeFunction('qaKey',()=>current.publicKey.toBase58())
await p.exposeFunction('qaSign',arr=>{
 const msg=Buffer.from(arr)
 assert(msg.toString().includes('Solana devnet'))
 proof.push(msg.toString())
 return [...nacl.sign.detached(msg,current.secretKey)]
})
await p.exposeFunction('qaSend',async arr=>{
 const tx=Transaction.from(Buffer.from(arr))
 assert(tx.feePayer.equals(payer.publicKey))
 assert.equal(tx.instructions.length,1)
 const inst=tx.instructions[0]
 assert.equal(inst.programId.toBase58(),'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
 assert.equal(inst.keys.length,0)
 assert(inst.data.toString().startsWith('OTR:2:CLAIM:'+M+':'))
 tx.sign(payer)
 sig=await c.sendRawTransaction(tx.serialize())
 console.log('MEMO',sig)
 return sig
})
await p.addInitScript(()=>{
 window.solana={connect:async()=>{let a=await window.qaKey();return {publicKey:{toBase58:()=>a}}},signMessage:async b=>({signature:Uint8Array.from(await window.qaSign([...b]))}),signAndSendTransaction:async tx=>({signature:await window.qaSend([...tx.serialize({requireAllSignatures:false})])})}
})
await p.route('**/*',async r=>{
 const u=new URL(r.request().url())
 if(u.host!=='localhost')return r.abort()
 if(!u.pathname.startsWith('/api'))return r.fulfill({path:'public'+(u.pathname==='/'?'/index.html':u.pathname)})
 let status=200,data
 await handler({method:r.request().method(),body:r.request().postDataJSON(),headers:{host:u.host,origin:u.origin,'content-type':'application/json'},query:Object.fromEntries(u.searchParams)},{setHeader(){},status(x){status=x;return this},json(x){data=x}})
 if(status!==200)console.log('HTTP',status,data.error)
 return r.fulfill({status,json:data})
})
await p.goto('https://localhost/#registry')
await p.fill('#mint',M);await shot('Look up the new SPL token')
await p.click('#lookup');await p.getByText(/Mint confirmed/).waitFor();await shot('Mint confirmed by devnet')
await p.getByText(/Propose a profile/).first().click()
await p.fill('#name','OTR Field Test');await p.fill('#description','A disposable Solana devnet community. This is a test.')
await p.fill('#website','https://example.org')
await p.setInputFiles('#icon','public/home.jpg')
await p.click('#review');await shot('Review profile and SHA-256 digest')
await p.click('#publish');await p.click('#sendMemo');await p.locator('#receipt small').waitFor();await shot('Submit a single signed Memo instruction')
await p.locator('#endorse').waitFor({timeout:55000})
await shot('Finalized on devnet and indexed')
await p.click('#callout');await shot('Pump callout prepared without posting');await p.click('.close')
await p.click('#endorse');await p.getByText(/No current balance/).waitFor();await shot('Non-holder endorsement rejected');await p.click('.close')
await p.click('#connect')
await p.getByRole('button',{name:'Disconnect'}).click()
current=wallet
await p.click('#endorse');await p.getByText(/1 raw endorsements?/).waitFor();await shot('Holder signature accepted')
const id=p.url().split('/').pop()
async function getJSON(path){return await p.evaluate(async path=>await (await fetch(path)).json(),path)}
const rec=await getJSON('/api/registry?id='+id)
assert.equal(rec.tx,sig);assert.equal(rec.signatures,1)
assert.equal(rec.verified,1);assert.deepEqual(await getJSON('/api/registry?feed=latest&mint='+M),[])
await p.click('#flag');await p.getByText(/1 \/ 3 prior groups reporting/).waitFor();await shot('Signed flag recorded')
await p.waitForTimeout(10300)
await p.click('#withdraw');await p.getByText(/0 \/ 3 prior groups reporting/).waitFor()
await shot('Withdrawal removes the vote')
const end=await getJSON('/api/registry?id='+id)
assert.equal(end.signatures,0);assert.equal(end.flags,0)
assert.deepEqual(await getJSON('/api/registry?feed=latest&mint='+M),[])
assert.equal(end.verified,0)
console.log('FLOW PASSED',id,M)
fs.writeFileSync('qa-output/test-proof.json',JSON.stringify({network:'devnet',mint:M,minted,sig,frames,proof,end,approved:[]}))
}catch(e){console.log('QA STOP',e.message.slice(0,210),(await p.locator('dialog').innerText().catch(()=>'' )).slice(0,200));throw e}
finally{await b.close()}
