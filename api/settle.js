import {QueueClient} from '@vercel/queue'
import {selectCluster,onCluster} from '../cluster.mjs'
import {address} from '../chain.mjs'
import {storage} from '../store.mjs'
import {snapshot} from './registry.js'
const queue=new QueueClient()
export default queue.handleNodeCallback(async task=>{
 if(!task.network||selectCluster(task.network)!==task.network)return
 return onCluster(task.network,async()=>{
 const db=await snapshot(await storage(),address(task.mint),Date.now)
 console.log('OTR automatic check',db.mint,db.claims.at(-1)?.closed||'open')
 })
})
