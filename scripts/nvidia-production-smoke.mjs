// One bounded production smoke. No raw inference output, secrets, or actual external tools.
import { writeFile, mkdir } from 'node:fs/promises'
const base = 'https://best-code-ide.enkhbat194.workers.dev'
const token = process.env.BESTCODE_AUTH_TOKEN
const evidence = { sha: process.env.GITHUB_SHA, passed: false, checks: [] }
let stage = 'initialization'
const check = (name, condition) => {
  stage = name
  if (!condition) throw new Error(name)
  evidence.checks.push(name)
}
async function call(path, body, auth=true) {
  stage = path === '/api/llm/providers' ? 'provider metadata request' : 'inference request'
  const response = await fetch(base+path, {method: body ? 'POST' : 'GET',
    headers: {...(auth ? {Authorization:'Bearer '+token}:{}), ...(body ? {'Content-Type':'application/json'}:{})},
    ...(body ? {body:JSON.stringify(body)}:{}),
    signal:AbortSignal.timeout(125000), redirect:'error'})
  if (!response.ok && auth && body?.provider === 'nvidia') {
    evidence.http_status = response.status
    // Extract only an allowlisted error identifier and numeric upstream status.
    // Never record response bodies or arbitrary error messages.
    const error = await response.clone().json().catch(()=>null)
    const message = typeof error?.error === 'string' ? error.error : ''
    const code = /^(AI_PROVIDER_ERROR|AI_PROVIDER_UNREACHABLE|AI_PROVIDER_NOT_CONFIGURED|AI_PROVIDER_INVALID_RESPONSE|AI_PROVIDER_INVALID_STREAM)\b/.exec(message)
    if (code) evidence.provider_error = code[1]
    const upstream = /^AI_PROVIDER_ERROR: nvidia HTTP (\d{3}); no automatic fallback$/.exec(message)
    if (upstream) evidence.upstream_status = Number(upstream[1])
  }
  return response
}
const message = {role:'user',content:'Reply with exactly OK.'}
const model = {provider:'nvidia',allow_paid:false}
try {
  check('protected owner credential configured', Boolean(token))
  check('unauthenticated provider metadata denied', (await call('/api/llm/providers',null,false)).status===401)
  const status=await call('/api/llm/providers')
  check('provider metadata HTTP success',status.ok)
  const info=await status.json()
  check('NVIDIA configured',info.providers?.some(p=>p.id==='nvidia'&&p.configured&&p.enabled))
  check('DeepSeek disabled',info.providers?.some(p=>p.id==='deepseek'&&!p.enabled))
  const denied=await call('/api/llm',{provider:'deepseek',allow_paid:false,messages:[message]})
  check('paid request denied',denied.status===403)
  const chat=await call('/api/llm',{...model,messages:[message],stream:false})
  check('live NVIDIA chat HTTP success',chat.ok)
  const result=await chat.json()
  check('live NVIDIA chat response',typeof result.message?.content==='string'&&result.message.content.trim().length>0)
  const stream=await call('/api/llm',{...model,messages:[message],stream:true})
  check('live NVIDIA streaming HTTP success',stream.ok&&stream.headers.get('content-type')?.includes('text/event-stream'))
  const streamText=await stream.text()
  check('live SSE completed',streamText.includes('[DONE]')&&streamText.includes('"finish_reason"'))
  const tools=[{type:'function',function:{name:'read_smoke_value',description:'Return a fixed synthetic test value',parameters:{type:'object',properties:{key:{type:'string'}},required:['key'],additionalProperties:false}}}]
  const ask={role:'user',content:'Call read_smoke_value with key probe, then report the returned value. Do not guess.'}
  const first=await call('/api/llm',{...model,messages:[ask],tools,stream:false})
  check('live NVIDIA tool response HTTP success',first.ok)
  const assistant=(await first.json()).message
  const tc=assistant?.tool_calls?.[0]
  check('live NVIDIA structured tool call',assistant?.tool_calls?.length===1&&tc?.id&&tc.function?.name==='read_smoke_value'&&JSON.parse(tc.function.arguments).key==='probe')
  const second=await call('/api/llm',{...model,messages:[ask,assistant,{role:'tool',tool_call_id:tc.id,content:'BESTCODE_SMOKE_714'}],tools,stream:false})
  check('live tool continuation HTTP success',second.ok)
  const final=(await second.json()).message
  check('live tool continuation value',typeof final?.content==='string'&&final.content.includes('BESTCODE_SMOKE_714'))
  evidence.passed=true
} catch {
  // Do not print errors that could contain provider response data.
  evidence.failure='smoke stopped after '+evidence.checks.length+' successful checks'
  evidence.failed_stage=stage
  process.exitCode=1
} finally {
  await mkdir('artifacts',{recursive:true})
  await writeFile('artifacts/nvidia-production-smoke.json',JSON.stringify(evidence,null,2))
  console.log(JSON.stringify(evidence))
}
