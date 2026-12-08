import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readAiStream } from '../../shared/aiStream.ts'
const sse = (...chunks) => new Response(chunks.join('\n')+'\n').body
const data = value => 'data: '+JSON.stringify(value)
const choice = (delta, finish_reason=null) => data({choices:[{delta,finish_reason}]})
const tool = (args, id='call_1') => choice({tool_calls:[{index:0,id,function:{name:'read_file',arguments:args}}]})
test('shared stream parses text and complete tool arguments', async()=>{
  const r=await readAiStream(sse(choice({content:'Hello'}),tool('{"path":'),choice({tool_calls:[{index:0,function:{arguments:'"README.md"}'}}]}),choice({},'tool_calls'),'data: [DONE]'),()=>{})
  assert.equal(r.content,'Hello')
  assert.deepEqual(JSON.parse(r.tool_calls[0].function.arguments),{path:'README.md'})
})
test('truncated, invalid, non-object and provider-error streams fail before tool execution',async()=>{
  for(const [stream,pattern] of [
    [sse(tool('{}')), /INCOMPLETE/],
    [sse(tool('{}'),choice({},'length'),'data: [DONE]'), /INCOMPLETE/],
    [sse(tool('{'),choice({},'tool_calls'),'data: [DONE]'), /ARGS_INVALID/],
    [sse(tool('[]'),choice({},'tool_calls'),'data: [DONE]'), /ARGS_INVALID/],
    [sse(tool('{}'),choice({},'stop'),'data: [DONE]'), /FINISH_INVALID/],
    [sse(data({error:{message:'sensitive'}}),'data: [DONE]'), /PROVIDER_ERROR/],
  ]) await assert.rejects(readAiStream(stream,()=>{}),pattern)
})
