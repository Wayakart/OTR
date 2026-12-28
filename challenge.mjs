let loading
function load(){
 if(!loading)loading=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  const fail=()=>{clearTimeout(timer);script.remove();loading=null;reject(Error('Could not load Cloudflare. Allow challenges.cloudflare.com and try again.'))}
  const timer=setTimeout(fail,15000)
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  script.onerror=fail
  script.onload=()=>{clearTimeout(timer);window.turnstile?resolve(window.turnstile):fail()}
  document.head.append(script)
 })
 return loading
}
export async function challenge(sitekey,action,parent){
 const box=document.createElement('div')
 box.setAttribute('role','status')
 box.textContent='Checking your browser…'
 parent.before(box)
 let widget,api,timer
 try{
  api=await load()
  const target=document.createElement('div')
  box.append(target)
  return await new Promise((resolve,reject)=>{
   const fail=()=>reject(Error('Browser check failed. Please try again.'))
   timer=setTimeout(fail,120000)
   widget=api.render(target,{sitekey,action,size:'flexible',appearance:'interaction-only',retry:'never',
    callback:resolve,'error-callback':fail,'expired-callback':fail,'timeout-callback':fail})
  })
 }finally{
  clearTimeout(timer)
  if(widget!=null)api.remove(widget)
  box.remove()
 }
}
