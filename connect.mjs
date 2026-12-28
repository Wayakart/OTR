const button=document.querySelector('#connect')
const modal=document.createElement('dialog')
modal.setAttribute('aria-labelledby','wallet-heading')
modal.className='wallet-modal'
document.body.append(modal)
let session=null
const providers=()=>{
 const items=[['Phantom',window.phantom?.solana],['Solflare',window.solflare]].filter(([,p])=>p?.connect)
 if(!items.length&&window.solana?.connect)items.push([window.solana.isPhantom?'Phantom':'Browser wallet',window.solana])
 return items
}
function clear(){
 const old=session
 session=null
 button.textContent='Connect Wallet'
 button.removeAttribute('title')
 if(old){
  old.provider.removeListener?.('disconnect',old.end)
  old.provider.removeListener?.('accountChanged',old.change)
 }
}
function attach(name,provider,key){
 clear()
 const update=k=>{
  const address=newPublicKey(k)
  session.address=address
  button.textContent=address.slice(0,4)+'…'+address.slice(-4)
  button.title=name+' · '+address
 }
 const end=()=>{if(session?.provider===provider){clear();modal.close()}}
 const change=k=>{if(session?.provider!==provider)return;modal.close();if(k)update(k);else end()}
 session={provider,name,change,end}
 update(key)
 provider.on?.('disconnect',end)
 provider.on?.('accountChanged',change)
}
function newPublicKey(key){
 const address=key?.toBase58?.()
 if(!address)throw Error('Wallet did not return a public address.')
 return address
}
async function connect(name,w){
 const result=await w.connect()
 const k=result?.publicKey||w.publicKey
 newPublicKey(k)
 attach(name,w,k)
}
function openMenu(){
 const first=!session
 modal.innerHTML='<form method="dialog"><button class="close" aria-label="Close wallet menu">×</button></form><h3 id="wallet-heading"></h3><p></p><div class="wallet-options"></div><div role="alert"></div>'
 const items=providers(),desc=modal.querySelector('p')
 modal.querySelector('h3').textContent=first?'Connect Wallet':session.name
 desc.textContent=session?session.address:items.length?'Choose a wallet. Connecting only shares your public address.':'Open OTR in Phantom or Solflare, or enable the browser extension.'
 const buttons=modal.querySelector('.wallet-options')
 function action(label,fn){
  const b=document.createElement('button')
  b.textContent=label
  b.onclick=async()=>{
   const error=modal.querySelector('[role=alert]')
   error.textContent=''
   const lock=v=>buttons.querySelectorAll('button').forEach(x=>x.disabled=v)
   lock(true)
   try{await fn(b)}catch(e){error.textContent=e.code===4001?'Connection cancelled.':e.message||'Unable to connect. Try again.'}finally{lock(false)}
  }
  buttons.append(b)
 }
 if(session){
  const current=session
  action('Copy address',async b=>{await navigator.clipboard.writeText(current.address);b.textContent='Copied'})
  action('Disconnect',async()=>{await current.provider.disconnect?.();clear();modal.close()})
 }else for(const [name,w] of items)action(name,async()=>{await connect(name,w);modal.close()})
 modal.showModal()
 return new Promise(done=>modal.addEventListener('close',done,{once:true}))
}
button.onclick=openMenu
export function connected(){return !!session}
export function checkAccount(w,address){
 if(session?.provider!==w||session.address!==address||(w.publicKey&&newPublicKey(w.publicKey)!==address))throw Error('Wallet changed. Review the proposal again with the current account.')
}
export async function wallet(){
 if(!session){
  const all=providers()
  if(all.length===1)await connect(...all[0])
  else await openMenu()
 }
 if(!session)return null
 const {provider,address}=session
 checkAccount(provider,address)
 return [provider,address]
}
