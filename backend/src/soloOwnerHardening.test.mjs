import test from 'node:test'
import assert from 'node:assert/strict'
import { handleFilesCommit } from './files.ts'
import { executeDeliveryMcpTool } from './mcpDeliveryTools.ts'
test('legacy opt-ins cannot bypass project and main protection',async t=>{
  const native=globalThis.fetch
  globalThis.fetch=async()=>{throw Error('Must not contact GitHub')}
  t.after(()=>{globalThis.fetch=native})
  const env={GITHUB_TOKEN:'fixture',ENABLE_LEGACY_REST_WRITES:'true',REQUIRE_APPROVALS:'false'}
  const call=(owner,repo,branch)=>handleFilesCommit(new Request('https://fixture/api/files/commit',{method:'POST',body:JSON.stringify({owner,repo,branch,path:'docs/test.md',content:'fixture'})}),env)
  assert.equal((await call('enkhbat194','best-code-ide','main')).status,409)
  assert.equal((await call('other','other','agent/test')).status,403)
  assert.equal((await call('enkhbat194','best-code-ide','random')).status,409)
})
test('automated delivery rejects non-draft PR requests before GitHub call',async t=>{
  const native=globalThis.fetch
  globalThis.fetch=async()=>{throw Error('Must not contact GitHub')}
  t.after(()=>{globalThis.fetch=native})
  const id='11111111-1111-1111-1111-111111111113'
  const operation={operation_id:id,project_id:'bestcode',repository:{owner:'enkhbat194',repo:'best-code-ide',full_name:'enkhbat194/best-code-ide'},branch:'agent/test',status:'pushed'}
  const env={APPROVALS:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json(operation)})}}
  const res=await executeDeliveryMcpTool('repository_create_pull_request',{project_id:'bestcode',operation_id:id,draft:false},'fixture',env)
  assert.equal(res.structuredContent.ok,false)
  assert.match(res.structuredContent.error.message,/DRAFT_REQUIRED/)
})
