import {AsyncLocalStorage} from 'node:async_hooks'

// CLI and tests stay on devnet unless explicitly configured. Web requests and
// queue jobs bind a cluster for their complete lifetime, including async retries.
export const network=process.env.OTR_NETWORK==='mainnet'?'mainnet':'devnet'
const scope=new AsyncLocalStorage()
export const cluster=()=>scope.getStore()??network
export const mainnetEnabled=()=>process.env.VERCEL_ENV==='production'||
 (!process.env.VERCEL_ENV&&network==='mainnet')
export function selectCluster(value){
 const enabled=mainnetEnabled()
 if(value===undefined)return enabled?'mainnet':'devnet'
 if(value==='devnet'||(value==='mainnet'&&enabled))return value
 return null
}
export function onCluster(name,fn){
 if(!name||selectCluster(name)!==name)throw Error('Invalid or unavailable network')
 return scope.run(name,fn)
}
