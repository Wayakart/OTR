// Descriptors are part of the signed manifest. Preserve field order in replay.
export const chunkSize=2400000
export const roles=['icon','header']
export function descriptor(role,x){
 const logo=role==='icon',motion=x.motion
 const max=motion?(logo?3000000:5000000):(logo?1000000:2000000)
 const width=motion?(logo?512:1500):(logo?1000:2048)
 if(!roles.includes(role)||typeof motion!=='boolean'||!['image/gif','image/webp'].includes(x.type)||
   !Number.isInteger(x.bytes)||x.bytes<1||x.bytes>max||typeof x.sha256!=='string'||!/^[a-f0-9]{64}$/.test(x.sha256)||
   !Number.isInteger(x.width)||!Number.isInteger(x.height)||x.width<1||x.height<1||x.width>width||
   x.height>(logo?width:motion?500:683)||Math.abs(x.width-(logo?1:3)*x.height)>(logo?0:1))
  throw Error(logo?'Use a square logo. Animated maximum 512 × 512, 3 MB.':'Use a 3:1 banner. Animated maximum 1500 × 500, 5 MB.')
 if(!Array.isArray(x.parts)||x.parts.length!==Math.ceil(x.bytes/chunkSize)||x.parts.some(h=>typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h)))throw Error('Invalid artwork parts')
 return {parts:x.parts,sha256:x.sha256,type:x.type,bytes:x.bytes,width:x.width,height:x.height,motion}
}
export function sizes(p){
 return [new TextEncoder().encode(JSON.stringify(p)).length,...roles.filter(k=>p[k]?.sha256).map(k=>p[k].bytes)]
}
