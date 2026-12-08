import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { readAiStream } from '../../shared/aiStream.ts'

const localAgentSource = await readFile(
  new URL('../../frontend/src/lib/localAgent.ts', import.meta.url),
  'utf8',
)

const requestSource = await readFile(new URL('../../frontend/src/lib/agentRequest.ts', import.meta.url), 'utf8')

test('assistant tool calls preserve the provider-required function type across agent rounds', async () => {
  assert.match(localAgentSource, /await requestAgentTurn\(/)
  assert.match(requestSource, /await readAiStream\(response\.body/)
  const events = [
    {choices:[{delta:{tool_calls:[{index:0,id:'call_1',function:{name:'read_file',arguments:'{"path":"README.md"}'}}]}}]},
    {choices:[{delta:{},finish_reason:'tool_calls'}]},
  ]
  const body = new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')+'data: [DONE]\n\n').body
  const message = await readAiStream(body,()=>{})
  assert.deepEqual(JSON.parse(JSON.stringify(message.tool_calls)), [
    {id:'call_1',type:'function',function:{name:'read_file',arguments:'{"path":"README.md"}'}},
  ])
})

test('tool result messages keep the matching tool_call_id for the next provider request', () => {
  assert.match(
    localAgentSource,
    /messages\.push\({ role: 'tool', tool_call_id: id, content: result\.slice\(0, MAX_RESULT_CHARS\) }\)/,
  )
})
