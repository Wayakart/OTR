import {createHmac,timingSafeEqual} from 'node:crypto'
import {demand} from './chain.mjs'

// One Siteverify exchange per operation. Upload chunks and retries share a
// grant for exactly one signed manifest. Ballots also bind the issuance time.
export function turnstile(secret,sitekey,post=fetch){
 function grant({account,id,action,time},domain,network,now){
  demand(secret&&sitekey,'Verification unavailable. Try again later.')
  demand(['proposal','endorse','flag','withdraw'].includes(action),'Unknown verification action')
  if(action!=='proposal')demand(Number.isSafeInteger(time)&&Math.abs(now-time)<300000,'Vote expired. Try again.')
  return createHmac('sha256',secret).update(JSON.stringify(['otr-v1',domain,network,account,id,action,action==='proposal'?null:time])).digest('hex')
 }
 return {sitekey,
  async issue(body,domain,network,now){
   const {token,purpose:action}=body
   const proof=grant({...body,action},domain,network,now)
   demand(typeof token==='string'&&token.length>0&&token.length<=2048,'Complete the bot check and try again.')
   let result
   try{
    const r=await post('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
     method:'POST',redirect:'error',signal:AbortSignal.timeout(9000),
     body:new URLSearchParams({secret,response:token})})
    if(r.ok)result=await r.json()
   }catch{}
   demand(result?.success===true&&result.hostname===domain&&result.action===action,'Bot check failed or expired. Try again.')
   return proof
  },
  check(body,domain,network,now){
   const expected=grant(body,domain,network,now)
   demand(typeof body.proof==='string'&&/^[0-9a-f]{64}$/.test(body.proof)&&timingSafeEqual(Buffer.from(expected),Buffer.from(body.proof)),'Verification required. Please retry the browser check.')
  }}
}
