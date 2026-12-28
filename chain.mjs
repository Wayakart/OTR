import {transaction,memo,memoText} from './payment.mjs'
export {memo,memoText}
import {PublicKey} from '@solana/web3.js'
import bs58 from 'bs58'
import nacl from 'tweetnacl'
import {message,checkedVotes,rules} from './protocol.mjs'
import {cluster} from './cluster.mjs'
export {network} from './cluster.mjs'
export function demand(ok,msg){if(!ok)throw Object.assign(Error(msg),{public:true})}
export function address(m){demand(typeof m==='string'&&new PublicKey(m).toBase58()===m,'Invalid address');return m}
export async function rpc(method,...params){
 const url=(cluster()==='mainnet'?process.env.SOLANA_RPC_URL:process.env.SOLANA_DEVNET_RPC_URL)||(cluster()==='devnet'?'https://api.devnet.solana.com':'https://api.mainnet-beta.solana.com')
 for(let attempt=0;attempt<3;attempt++){
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:1,jsonrpc:'2.0',method,params}),signal:AbortSignal.timeout(9500)})
 if(r.status===429&&attempt<2){
  await new Promise(done=>setTimeout(done,1800*(attempt+1)+Math.random()*400))
  continue
 }
 demand(r.ok,'Solana RPC unavailable. Retry later.')
 const j=await r.json()
 demand(!j.error,'Chain evidence unavailable. Retry later.')
 return j.result
 }
}
const finalized={commitment:'finalized'},parsed={...finalized,encoding:'jsonParsed'}
const info=a=>a?.data?.parsed?.info
const positive=(a,m,w)=>info(a)?.mint===m&&info(a)?.owner===w&&BigInt(info(a).tokenAmount.amount)>0n
export async function checkMint(m,call=rpc){
 const a=(await call('getAccountInfo',address(m),parsed)).value
 demand(a?.data?.parsed?.type==='mint'&&['spl-token','spl-token-2022'].includes(a.data.program),'No SPL mint found')
 return {decimals:info(a).decimals,metadata:info(a).extensions?.find(e=>e.extension==='tokenMetadata')?.state?.name||''}
}
export function verify(e,domain,now){
 demand(['endorse','withdraw','flag'].includes(e.action)&&e.domain===domain&&e.network===cluster()&&Number.isSafeInteger(e.time)&&Math.abs(now-e.time)<300000,'Invalid or expired action')
 demand(nacl.sign.detached.verify(Buffer.from(message(e)),bs58.decode(e.signature),new PublicKey(e.account).toBytes()),'Invalid signature')
}
export async function prepare(account,text,call=rpc,payment=null){
 const blockhash=(await call('getLatestBlockhash',{commitment:'confirmed'})).value.blockhash
 const tx=transaction(account,blockhash,text,payment,cluster())
 const raw=tx.serialize({requireAllSignatures:false}).toString('base64')
 const sim=await call('simulateTransaction',raw,{encoding:'base64',commitment:'confirmed'})
 demand(!sim.value.err,'Simulation failed. Check fee balance.')
 const fee=(await call('getFeeForMessage',tx.serializeMessage().toString('base64'),{commitment:'confirmed'})).value
 demand(Number.isSafeInteger(fee),'Fee unavailable')
 return {blockhash,fee}
}
const budget='ComputeBudget111111111111111111111111111111'
const lighthouse='L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'
// Accept only wallet-added unit price/limit prefixes and the observed
// Lighthouse payer assertion suffix. Never strip arbitrary instructions.
function coreInstructions(msg){
 const list=msg.instructions.slice(),seen=new Set()
 const program=i=>msg.accountKeys[i?.programIdIndex]
 while(list.length&&program(list[0])===budget){
  const ix=list.shift(),data=bs58.decode(ix.data),tag=data[0]
  demand(ix.accounts.length===0&&!seen.has(tag)&&
   ((tag===2&&data.length===5)||(tag===3&&data.length===9)),'Unexpected compute budget instruction')
  seen.add(tag)
 }
 if(program(list.at(-1))===lighthouse){
  const ix=list.pop(),data=bs58.decode(ix.data)
  demand(ix.accounts.length===1&&ix.accounts[0]===0&&data.length===26&&data[0]===6&&
    data[1]===4&&data[2]===3&&data[3]===0&&data[12]===4&&data[13]===3&&data[14]===0,
    'Unexpected wallet assertion')
 }
 return list
}
export async function receipt(sig,account,text,call=rpc,payment=null){
 demand(typeof sig==='string'&&bs58.decode(sig).length===64,'Invalid receipt')
 const tx=await call('getTransaction',sig,{encoding:'json',...finalized,maxSupportedTransactionVersion:0})
 demand(tx,'Waiting for finality')
 const msg=tx.transaction.message
 const expected=transaction(account,msg.recentBlockhash,text,payment,cluster()).instructions
 demand(!tx.meta.err,'Solana execution failed. Check the transaction on the explorer.')
 demand(msg.accountKeys[0]===account&&(!tx.transaction.signatures||tx.transaction.signatures[0]===sig),'Receipt payer or signature mismatch')
 demand(!tx.meta.innerInstructions?.some(group=>group.instructions.length),'Unexpected inner instructions')
 const core=coreInstructions(msg)
 demand(core.length===expected.length&&
  expected.every((ix,j)=>{
   const i=core[j]
   return msg.accountKeys[i.programIdIndex]===ix.programId.toBase58()&&i.accounts.length===ix.keys.length&&
    ix.keys.every((key,k)=>key.pubkey.toBase58()===msg.accountKeys[i.accounts[k]])&&
    bs58.encode(ix.data)===i.data
  }),'Invalid memo or storage payment')
 return tx.slot
}
const details=(sig,call)=>call('getTransaction',sig,{...parsed,maxSupportedTransactionVersion:0})
async function history(account,call,slot){
 const rows=[]
 let before
 for(let i=0;i<8;i++){
  const page=await call('getSignaturesForAddress',account,{...finalized,limit:64,minContextSlot:slot,...(before?{before}:{})})
  rows.push(...page.filter(x=>x.slot<=slot))
  if(rows.length>=64||page.length<64)return rows.slice(0,64)
  before=page.at(-1).signature
 }
 demand(false,'Historical window unavailable')
}
export async function holder(account,c,call=rpc,asOf=Date.now()){
 const {value,context}=await call('getTokenAccountsByOwner',account,{mint:c.mint},{...parsed,minContextSlot:c.slot})
 const owned=value.filter(t=>positive(t.account,c.mint,account))
 demand(owned.length,'No current balance for this mint')
 owned.sort((a,b)=>a.pubkey<b.pubkey?-1:a.pubkey>b.pubkey?1:0)
 return observations(account,c,owned[0].pubkey,context.slot,call,asOf)
}
export async function observations(account,c,token,observed,call=rpc,asOf=Date.now()){
 const context={slot:observed}
 const [entries,wallet]=await Promise.all([history(token,call,context.slot),history(account,call,context.slot)])
 const rows=entries.filter(x=>!x.err&&x.slot<=context.slot)
 demand(rows.length,'Token history pending. Please retry.')
 // Latest successful pre-memo token snapshot. Never infer prior status from age.
 const before=!c.holdMs&&rows.find(r=>r.slot<c.slot)
 const source=rows.at(-1)
 const tx=await details(source.signature,call)
 demand(tx?.meta&&!tx.meta.err&&tx.slot===source.slot,'Missing token history. Retry.')
 const keys=tx.transaction.message.accountKeys.map(k=>k.pubkey)
 const position=keys.indexOf(token)
 const balances=tx.meta.postTokenBalances||[]
 const out=balances.find(b=>b.accountIndex===position&&b.mint===c.mint&&b.owner===account)
 demand(out,'Cannot establish token account history.')
 let prior=false
 if(before){
  const prev=before.signature===source.signature?tx:await details(before.signature,call)
  demand(prev?.meta&&!prev.meta.err&&prev.slot===before.slot,'Missing pre-proposal balance.')
  const idx=prev.transaction.message.accountKeys.findIndex(k=>k.pubkey===token)
  prior=prev.meta.postTokenBalances?.some(b=>b.accountIndex===idx&&b.mint===c.mint&&b.owner===account&&BigInt(b.uiTokenAmount.amount)>0n)===true
 }
 const peers=new Set()
 // Direct token movements only. Ignore pool accounts unless their owner is a voter.
 const pre=tx.meta.preTokenBalances||[]
 for(const b of pre){
  const after=balances.find(x=>x.accountIndex===b.accountIndex)
  if(b.mint===c.mint&&b.owner&&b.owner!==account&&BigInt(b.uiTokenAmount.amount)>BigInt(after?.uiTokenAmount.amount||0))peers.add(b.owner)
 }
 const first=wallet.filter(x=>!x.err&&x.slot<=context.slot).at(-1)
 let funder=null
 if(first){
  const funding=first.signature===source.signature?tx:await details(first.signature,call)
  demand(funding?.meta&&!funding.meta.err,'Missing wallet history.')
  const transfer=funding.transaction.message.instructions.find(i=>i.program==='system'&&i.parsed?.type==='transfer'&&i.parsed.info.destination===account)
  funder=transfer?.parsed.info.source||null
 }
 const age=c.holdMs?{asOf,latest:rows[0].signature,since:await heldSince(token,account,c.mint,observed,asOf,call,rows,tx)}:{prior,priorTx:before?.signature||null}
 if(c.holdMs)demand(age.since!==null,'No current balance for this mint')
 return {token,observed:context.slot,amount:out.uiTokenAmount.amount,...age,tx:source.signature,slot:source.slot,payer:keys[0],peers:[...peers].sort(),funder,fundingTx:first?.signature||null}
}
// Historical SPL account state, reconstructed from the last successful
// account transaction at or before the requested slot. No guessing on missing data.
export async function heldAt(token,account,mint,slot,call=rpc){
 const latest=(await history(token,call,slot)).find(x=>!x.err)
 demand(latest,'Missing historical balance')
 const tx=await details(latest.signature,call)
 demand(tx?.meta&&!tx.meta.err&&tx.slot===latest.slot&&Array.isArray(tx.meta.postTokenBalances),'Missing historical transaction')
 const i=tx.transaction.message.accountKeys.findIndex(k=>k.pubkey===token)
 demand(i>=0,'Missing transaction account')
 return tx.meta.postTokenBalances.some(b=>b.accountIndex===i&&b.mint===mint&&b.owner===account&&BigInt(b.uiTokenAmount.amount)>0n)
}
export async function balances(c,call=rpc){
 const votes=Object.values(c.ballots).filter(e=>!e.invalid&&e.action!=='withdraw')
 const lost=[],slots=[]
 for(let i=0;i<votes.length;i+=100){
  const batch=votes.slice(i,i+100)
  const r=await call('getMultipleAccounts',batch.map(e=>e.proof.token),{...parsed,minContextSlot:Math.max(...batch.map(e=>e.proof.observed))})
  demand(r.value.length===batch.length,'Incomplete balance snapshot')
  slots.push(r.context.slot)
  r.value.forEach((a,j)=>{if(!positive(a,c.mint,batch[j].account))lost.push(batch[j].account)})
 }
 return {lost,slots}
}

// Scan backwards from a finalized snapshot. A zero, close or ownership
// change breaks the streak. Truncation can delay credit, never extend it.
export async function heldSince(token,account,mint,slot,asOf,call=rpc,entries,known){
 const rows=entries??(await history(token,call,slot)).filter(r=>!r.err)
 demand(rows.length,'Missing token history. Retry later.')
 let since=null
 for(const row of rows){
  const tx=known&&row.signature===rows.at(-1).signature?known:await details(row.signature,call)
  demand(tx?.meta&&!tx.meta.err&&tx.slot===row.slot&&Array.isArray(tx.meta.postTokenBalances),'Missing holding evidence. Retry later.')
  const idx=tx.transaction.message.accountKeys.findIndex(k=>k.pubkey===token)
  demand(idx>=0,'Invalid token history')
  const positiveAt=list=>list?.some(b=>b.accountIndex===idx&&b.owner===account&&b.mint===mint&&BigInt(b.uiTokenAmount.amount)>0n)
  if(!positiveAt(tx.meta.postTokenBalances))break
  const stamp=tx.blockTime??row.blockTime
  demand(Number.isSafeInteger(stamp)&&stamp>0,'Missing transaction time. Retry later.')
  since=stamp*1000
  if(since+rules.hold<=asOf||!positiveAt(tx.meta.preTokenBalances))break
 }
 return since
}
// Reuse the signed ballot's independently replayable observation only if
// the most recent finalized successful transaction is still identical.
export async function recheckSince(v,mint,slot,at,call=rpc){
 const rows=(await history(v.proof.token,call,slot)).filter(r=>!r.err)
 demand(rows.length,'Missing token history. Retry later.')
 if(rows[0].signature===v.proof.latest)return v.proof.since
 return heldSince(v.proof.token,v.account,mint,slot,at,call,rows)
}
export async function holdingCheck(c,at,call=rpc){
 const votes=checkedVotes(c,at),holdings=[]
 for(let i=0;i<votes.length;i+=100){
  const batch=votes.slice(i,i+100)
  const r=await call('getMultipleAccounts',batch.map(e=>e.proof.token),{...parsed,minContextSlot:Math.max(...batch.map(e=>e.proof.observed))})
  demand(r.value.length===batch.length,'Incomplete holding snapshot')
  const slot=r.context.slot
  const shared=call===rpc&&!(cluster()==='devnet'?process.env.SOLANA_DEVNET_RPC_URL:process.env.SOLANA_RPC_URL)
  const width=shared?1:3
  for(let j=0;j<batch.length;j+=width){
   if(shared&&j)await new Promise(resolve=>setTimeout(resolve,650))
   holdings.push(...await Promise.all(batch.slice(j,j+width).map(async(v,k)=>{
    const {account}=v
    const since=positive(r.value[j+k],c.mint,account)?await recheckSince(v,c.mint,slot,at,call):null
    return {account,slot,since}
   })))
  }
 }
 return {holdings}
}
