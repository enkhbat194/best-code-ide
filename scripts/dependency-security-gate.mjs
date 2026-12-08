import { spawnSync } from 'node:child_process'
let blocked=false
for(const dir of ['backend','frontend']){
  const run=spawnSync('npm',['audit','--json','--package-lock-only'],{cwd:dir,encoding:'utf8',maxBuffer:16*1024*1024})
  if(run.error)throw run.error
  const report=JSON.parse(run.stdout)
  const counts=report.metadata?.vulnerabilities
  if(report.error||!counts||!report.vulnerabilities)throw Error('Audit unavailable: '+dir)
  console.log('DEPENDENCY_GATE '+JSON.stringify({scope:dir,counts,remaining:Object.entries(report.vulnerabilities).map(([name,v])=>({name,severity:v.severity,range:v.range}))}))
  if(counts.high||counts.critical)blocked=true
}
if(blocked)throw Error('High or critical dependency findings require remediation before merge')
