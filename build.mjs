import {build} from 'esbuild'
import fs from 'node:fs'
await build({entryPoints:['client.mjs'],bundle:true,minify:true,outfile:'public/app.js',inject:['buffer.mjs'],define:{'process.env.NODE_ENV':'"production"','global':'globalThis'}})
const files=['README.md','LICENSE','SECURITY.md','protocol.mjs','reviews.json','client.mjs','api/registry.js','public/index.html','public/style.css','build.mjs','buffer.mjs','vercel.json','package.json','test.mjs']
fs.mkdirSync('public/source',{recursive:true})
for(const f of files)fs.copyFileSync(f,'public/source/'+f.replace('/','-')+'.txt')
