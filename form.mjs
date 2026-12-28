// Normalize user input only. Signed manifests still use the strict protocol parser.
export function formLink(value,social=false){
 let s=value.trim()
 if(!s)return ''
 if(social&&/^@?[a-zA-Z0-9_]{1,15}$/.test(s))s='x.com/'+s.replace(/^@/,'')
 const example=social?'Enter an X handle or an x.com profile or community link.':'Enter a website like https://example.com.'
 if(/[\s\\\u0000-\u001f\u007f]/.test(s)||s.startsWith('/'))throw Error(example)
 if(!/^[a-z][a-z0-9+.-]*:/i.test(s))s='https://'+s
 if(!/^https:\/\/[^/]/i.test(s))throw Error('Use a secure link starting with https://.')
 let url
 try{url=new URL(s)}catch{throw Error(example)}
 if(url.username||url.password||url.port)throw Error('Remove login details and custom ports from this link.')
 if(url.hash)throw Error('Remove the # fragment from the end of this link.')
 const h=url.hostname
 if(h.includes('xn--')||/[^\x00-\x7f]/.test(s.split('/')[2]))throw Error('Use a plain ASCII domain without internationalized labels.')
 if(!h.includes('.')||/^[0-9.]+$/.test(h)||h.endsWith('.local')||h.endsWith('.localhost')||h.split('.').some(part=>!/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/i.test(part)))throw Error(example)
 if(social&&(!['x.com','www.x.com'].includes(h)||url.pathname==='/'))throw Error(example)
 if(url.href.length>220)throw Error('Shorten the link to 220 characters or fewer.')
 return url.href
}
export function formFields(raw){
 const errors={},values={}
 for(const [key,label,max] of [['name','community name',48],['description','description',360]]){
  const s=raw[key].trim()
  values[key]=s
  if(!s)errors[key]='Enter a '+label+'.'
  else if(s.length>max)errors[key]='Use '+max+' characters or fewer.'
  else if(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s))errors[key]='Remove line breaks, tabs and hidden control characters.'
 }
 for(const key of ['website','social']){
  try{values[key]=formLink(raw[key],key==='social')}catch(e){errors[key]=e.message}
 }
 if(!raw.website.trim()&&!raw.social.trim())errors.website=errors.social='Add a website or X profile. Only one is required.'
 return {errors,values}
}
