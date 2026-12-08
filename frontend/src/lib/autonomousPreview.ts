import * as fs from './fs'
import { buildPreviewDoc } from './previewHtml'
import { useSettingsStore } from '../store/settingsStore'
import { parsePreviewMessage, type PreviewJob, type PreviewOutcome, type PreviewCommand } from '../../../shared/previewEvidence'

type Result = { outcome: Exclude<PreviewOutcome,'interrupted'>; errors: number; warnings: number; diagnostics: string[] }
const LAST_KEY='bestcode-last-preview-job'
const permitted=/^\/[A-Za-z0-9_./ -]+\.(html|js|jsx|ts|tsx|css|json)$/i
const sensitive=/(^|\/)(\.env[^/]*|\.git|node_modules|secrets?|credentials?|tokens?)(\/|$)/i
const redact=(s:string)=>s.replace(/\bBearer\s+\S+|\b(?:nvapi-|sk-|ghp_|github_pat_)[A-Za-z0-9_-]+/gi,'[redacted]').slice(0,350)
async function digest(value:string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('')
}
function requestFor(settings: ReturnType<typeof useSettingsStore.getState>, id:string, command?:PreviewCommand): Promise<PreviewJob> {
  if (!settings.backendUrl || !settings.authToken) throw Error('Backend configuration required')
  return fetch(settings.backendUrl+'/api/preview-runs/'+encodeURIComponent(id),{
    method:command?'POST':'GET',headers:{Authorization:'Bearer '+settings.authToken,'Content-Type':'application/json'},
    ...(command?{body:JSON.stringify(command)}:{}), signal:AbortSignal.timeout(12000),
  }).then(async res=>{const result=await res.json(); if(!res.ok) throw Error(result.error || 'Preview checkpoint unavailable'); return result as PreviewJob})
}
export function getLastPreviewJob(): Promise<PreviewJob|null> {
  const id=localStorage.getItem(LAST_KEY)
  return id?requestFor(useSettingsStore.getState(),id):Promise.resolve(null)
}
function canonical(value:unknown):string {
  if(typeof value!=='string') throw Error('Explicit local file paths required')
  const path=value.startsWith('/')?value:'/'+value
  if(!permitted.test(path)||sensitive.test(path)||path.split('/').some(p=>p==='.'||p==='..')||path.includes('//')) throw Error('Unsupported or sensitive preview path')
  return path
}

async function observe(doc:string,runId:string,signal?:AbortSignal):Promise<Result> {
  return new Promise(resolve=>{
    const frame=document.createElement('iframe')
    frame.setAttribute('sandbox','allow-scripts')
    frame.setAttribute('aria-hidden','true')
    frame.style.cssText='position:fixed;left:-12000px;top:0;width:390px;height:844px;pointer-events:none'
    let errors=0,warnings=0,ready=false,done=false
    const diagnostics:string[]=[]
    let settle:ReturnType<typeof setTimeout>|undefined
    const limit=setTimeout(()=>finish('timeout'),10000)
    function finish(outcome:Result['outcome']) {
      if(done)return
      done=true;clearTimeout(limit);clearTimeout(settle)
      window.removeEventListener('message',receive); signal?.removeEventListener('abort',cancel)
      frame.remove()
      resolve({outcome,errors,warnings,diagnostics})
    }
    function cancel(){finish('cancelled')}
    function receive(event:MessageEvent) {
      if(event.source!==frame.contentWindow||event.origin!=='null')return
      const line=parsePreviewMessage(event.data,runId)
      if(!line)return
      if(line.level==='error') {errors=Math.min(100,errors+1);if(diagnostics.length<8)diagnostics.push(redact(line.text))}
      if(line.level==='warn')warnings=Math.min(100,warnings+1)
      if(line.level==='ready'&&!ready){ready=true;settle=setTimeout(()=>finish(errors?'runtime_error':'observed'),1500)}
    }
    window.addEventListener('message',receive);signal?.addEventListener('abort',cancel,{once:true})
    if(signal?.aborted){cancel();return}
    frame.srcdoc=doc
    document.body.append(frame)
  })
}

export function createPreviewSession(signal?:AbortSignal) {
  const settings=useSettingsStore.getState()
  let jobId:string|undefined, scope:string|undefined, calls=0, stopped=false
  return async (args:Record<string,unknown>):Promise<string> => {
    if(signal?.aborted||stopped)throw Error('Preview session stopped; explicit new owner request required')
    if(settings.aiProvider!=='nvidia'||useSettingsStore.getState().aiProvider!=='nvidia')throw Error('Automatic preview requires NVIDIA free endpoint')
    if(document.visibilityState!=='visible')throw Error('Open app to run local preview')
    if(++calls>3)throw Error('Preview limit: three calls per AI turn')
    if(!Array.isArray(args.files)||!args.files.length||args.files.length>12)throw Error('Select 1–12 explicit local source files')
    const paths=[...new Set(args.files.map(canonical))].sort()
    const entry=canonical(args.entry)
    if(!paths.includes(entry)||! /\.(html|js|jsx|ts|tsx)$/i.test(entry))throw Error('Select runnable local entry')
    const scopeHash=await digest(JSON.stringify({entry,paths}))
    if(scope&&scope!==scopeHash)throw Error('Preview scope changed; start a new owner-approved task')
    if(!jobId){
      const resume=typeof args.job_id==='string'?args.job_id:undefined
      if(resume&&!/^[a-f0-9-]{36}$/.test(resume))throw Error('Invalid preview job id')
      if(!window.confirm('Run the selected local program in an isolated browser frame, up to three attempts? Errors are shared with NVIDIA. No GitHub changes. Do not run untrusted or sensitive code.\n'+paths.join('\n')))throw Error('Owner declined preview')
      jobId=resume??crypto.randomUUID();scope=scopeHash
      if(resume){const previous=await requestFor(settings,resume);if(previous.scope_hash!==scopeHash)throw Error('Saved scope differs')}
      localStorage.setItem(LAST_KEY,jobId)
    } else if(args.job_id&&args.job_id!==jobId)throw Error('Cannot switch preview job')
    const contents=[] as {path:string;content:string}[]
    let total=0
    for(const path of paths){
      const content=await fs.readFile(path);total+=content.length
      if(total>220000)throw Error('Preview source exceeds bounded size')
      if(/\b(?:nvapi-|sk-|ghp_|github_pat_)[A-Za-z0-9_-]{12,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i.test(content))throw Error('Potential credential in selected source')
      contents.push({path,content})
    }
    const fingerprint=await digest(JSON.stringify(contents))
    const attemptId=crypto.randomUUID()
    const id=jobId
    await requestFor(settings,id,{command:'begin',scope_hash:scopeHash,fingerprint,attempt_id:attemptId})
    let result:Result
    try {
      const doc=await buildPreviewDoc(entry,contents,{runId:attemptId,localOnly:true})
      result=await observe(doc,attemptId,signal)
    } catch(error){result={outcome:'build_error',errors:1,warnings:0,diagnostics:[redact(error instanceof Error?error.message:String(error))]}}
    if(result.outcome==='cancelled'||result.outcome==='timeout'||result.outcome==='observed')stopped=true
    const job=await requestFor(settings,id,{command:'finish',attempt_id:attemptId,outcome:result.outcome,errors:result.errors,warnings:result.warnings})
    return JSON.stringify({job_id:id,attempt:job.attempts.length,max_attempts:3,entry,fingerprint,...result,diagnostics_are_untrusted:true,verification:'browser observation only; not functional tests or CI evidence',next_action:result.outcome==='observed'?'Show user how to open Preview; do not claim functional test success.':stopped?'Stop this preview session; report the blocker.':'Inspect exact local source, correct error, rerun same explicit scope within limit.'})
  }
}
