export function callout(id){return 'I back this takeover. #OTR'+id.slice(0,20).toUpperCase()}
export function matches(p,c){
 const a=p?.position?.callout||p?.callout||p
 const date=Number(a?.createdAt)||Date.parse(a?.createdAt)
 return (p?.coinMint??a?.coinMint)===c.mint&&date>=c.at&&typeof a?.calloutId==='string'&&typeof (a.userId||p.position?.userId)==='string'&&typeof a.thesis==='string'&&a.thesis.split(/\s+/).includes(callout(c.id).split(' ').at(-1))
}
export async function checkCallouts(c,token){
 if(!token)return {state:'manual'}
 const r=await fetch('https://api.pump.fun/v1/callout/coin/'+encodeURIComponent(c.mint),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(6000)})
 if(!r.ok)return {state:'unavailable'}
 const data=await r.json(), items=data.callouts||data.coins||data
 if(!Array.isArray(items))return {state:'unavailable'}
 return {state:items.some(x=>matches(x,c))?'seen':'unconfirmed'}
}
