import {QueueClient} from '@vercel/queue'
import {address,network} from '../chain.mjs'
import {storage} from '../store.mjs'
import {snapshot} from './registry.js'
const queue=new QueueClient()
export default queue.handleNodeCallback(async task=>{
 if(task.network!==network)return
 const db=await snapshot(await storage(),address(task.mint),Date.now)
 console.log('OTR automatic check',db.mint,db.claims.at(-1)?.closed||'open')
})
