import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requestAi, providerStatus, selectProvider } from './aiProvider.ts'
import { handleLlm } from './llm.ts'

const env = { NVIDIA_API_KEY: 'test-nvidia-key', DEEPSEEK_API_KEY: 'test-deepseek-key' }
test('NVIDIA is default; paid and unknown providers fail closed', () => {
  assert.equal(selectProvider(env, undefined, false).id, 'nvidia')
  assert.throws(() => selectProvider(env, 'deepseek', true), /PAID_AI_DISABLED/)
  assert.throws(() => selectProvider({...env, ALLOW_PAID_AI:'true'}, 'deepseek', false), /PAID_AI_DISABLED/)
  assert.equal(selectProvider({...env, ALLOW_PAID_AI:'true'}, 'deepseek', true).id, 'deepseek')
  assert.throws(() => selectProvider(env, 'https://evil.invalid', true), /NOT_ALLOWED/)
  assert.throws(() => selectProvider({}, 'nvidia', false), /NOT_CONFIGURED/)
  assert.doesNotMatch(JSON.stringify(providerStatus(env)), /test-nvidia-key|test-deepseek-key/)
})

test('NVIDIA streaming + tools; fixed destination, bounded tokens, no fallback, safe errors', async () => {
  const original = globalThis.fetch
  const calls = []
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({url, init})
      return new Response('data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"read_file","arguments":"{}"}}]}}]}\n\ndata: [DONE]\n\n', {headers:{'Content-Type':'text/event-stream'}})
    }
    const request = new Request('https://worker.invalid/api/llm', {method:'POST', body:JSON.stringify({messages:[{role:'user',content:'read file'}],tools:[{type:'function',function:{name:'read_file'}}],stream:true,model:'evil',endpoint:'https://evil.invalid'})})
    const res = await handleLlm(request, env)
    assert.equal(res.status,200)
    assert.match(await res.text(), /tool_calls/)
    assert.equal(calls[0].url,'https://integrate.api.nvidia.com/v1/chat/completions')
    const payload = JSON.parse(calls[0].init.body)
    assert.equal(payload.model,'nvidia/nemotron-3-ultra-550b-a55b')
    assert.equal(payload.max_tokens,4096)
    assert.equal(payload.tool_choice,'auto')
    assert.equal(calls[0].init.redirect,'manual')
    assert.equal(calls[0].init.headers.Accept,'text/event-stream')
    assert.deepEqual(payload.chat_template_kwargs,{enable_thinking:true,force_nonempty_content:true})
    globalThis.fetch = async () => { calls.push('quota'); return new Response('private test-nvidia-key', {status:429}) }
    await assert.rejects(requestAi(env,{messages:[],stream:false}), e => e.status===429 && !e.message.includes('test-nvidia-key'))
    assert.equal(calls.length,2)
    await assert.rejects(requestAi(env,{provider:'deepseek',allow_paid:true,messages:[],stream:false}), /PAID_AI_DISABLED/)
    assert.equal(calls.length,2)
    globalThis.fetch = async (url,init) => {
      assert.equal(url,'https://api.deepseek.com/chat/completions')
      assert.equal(JSON.parse(init.body).model,'deepseek-chat')
      return new Response(JSON.stringify({choices:[{message:{role:'assistant',content:'ok'}}]}))
    }
    const paid = new Request('https://worker.invalid/api/llm',{method:'POST',body:JSON.stringify({provider:'deepseek',allow_paid:true,messages:[{role:'user',content:'test'}]})})
    assert.equal((await handleLlm(paid,{...env,ALLOW_PAID_AI:'true'})).status,200)
  } finally { globalThis.fetch = original }
})

test('plain NVIDIA request does not use tool-specific options and redirects are refused', async () => {
  const original = globalThis.fetch
  try {
    let count = 0
    globalThis.fetch = async (url, init) => {
      count++
      assert.equal(init.redirect, 'manual')
      assert.equal(init.headers.Accept, 'application/json')
      assert.deepEqual(JSON.parse(init.body).chat_template_kwargs, {enable_thinking:false})
      return new Response(null, {status:302, headers:{location:'https://untrusted.invalid'}})
    }
    await assert.rejects(requestAi(env,{messages:[{role:'user',content:'OK'}],stream:false}), /HTTP 302/)
    assert.equal(count,1)
  } finally { globalThis.fetch = original }
})
