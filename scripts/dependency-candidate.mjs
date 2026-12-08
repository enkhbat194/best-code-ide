import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const npm=(dir,args)=>spawnSync('npm',args,{cwd:dir,encoding:'utf8',maxBuffer:20*1024*1024})
const json=(dir,args)=>{
  const r=npm(dir,args)
  const data=JSON.parse(r.stdout)
  if(data.error||!data.vulnerabilities)throw Error('audit unavailable '+dir)
  return data
}
function audit(dir,stage){
  const full=json(dir,['audit','--json','--package-lock-only'])
  const prod=json(dir,['audit','--json','--package-lock-only','--omit=dev'])
  const lock=JSON.parse(readFileSync(dir+'/package-lock.json','utf8'))
  for(const [name,v] of Object.entries(full.vulnerabilities)){
    console.log('DEPENDENCY_ROW '+JSON.stringify({stage,scope:dir,name,severity:v.severity,production:Boolean(prod.vulnerabilities[name]),nodes:(v.nodes??[]).map(path=>({path,version:lock.packages[path]?.version})),range:v.range,fix:v.fixAvailable,via:v.via.map(a=>typeof a==='string'?a:{title:a.title,url:a.url,range:a.range,severity:a.severity,cwe:a.cwe,source:a.source})}))
  }
  console.log('DEPENDENCY_TOTAL '+JSON.stringify({stage,scope:dir,full:full.metadata.vulnerabilities,production:prod.metadata.vulnerabilities}))
}
for(const dir of ['backend','frontend']){
  audit(dir,'before')
  if(dir==='backend'){
    const metadata=npm(dir,['view','wrangler@4.171.1','peerDependencies','engines','--json'])
    if(metadata.status!==0)throw Error('Wrangler peer metadata unavailable')
    const peers=JSON.parse(metadata.stdout)
    console.log('WRANGLER_METADATA '+JSON.stringify(peers))
    const range=peers.peerDependencies?.['@cloudflare/workers-types']
    const packages=['wrangler@4.171.1',...(typeof range==='string'&&range?['@cloudflare/workers-types@'+range]:[])]
    const upgrade=npm(dir,['install','--save-dev','--save-exact','--package-lock-only','--ignore-scripts',...packages])
    if(upgrade.status!==0){
      console.log('WRANGLER_RESOLUTION '+String(upgrade.stderr).split('\n').filter(line=>/npm (error|ERR!) (code|ERESOLVE|Found:|Could not resolve|peer |Conflicting|Unsupported|EBADENGINE|ETARGET|No matching)/i.test(line)).slice(0,20).join('\n'))
      throw Error('Wrangler candidate resolution failed')
    }
  }
  const fix=npm(dir,['audit','fix','--package-lock-only','--ignore-scripts','--json'])
  console.log('FIX_EXIT '+dir+' '+fix.status)
  if(fix.error)throw fix.error
  audit(dir,'after')
  for(const file of ['package.json','package-lock.json']){
    const path=dir+'/'+file
    const data=readFileSync(path)
    const encoded=data.toString('base64')
    console.log('CANDIDATE_META '+JSON.stringify({path,sha256:createHash('sha256').update(data).digest('hex'),length:encoded.length}))
    for(let i=0;i<encoded.length;i+=6000)console.log('CANDIDATE_CHUNK '+JSON.stringify({path,offset:i,data:encoded.slice(i,i+6000)}))
  }
}
