import assert from 'node:assert/strict'
import test from 'node:test'
import { ApprovalStore } from './approvalStore.ts'
import { executeSafeWriteMcpTool } from './mcpWriteTools.ts'
import { gatewayTool } from './toolGateway.ts'
class Storage {
  values = new Map()
  async get(key) { return this.values.get(key) }
  async put(key,value) { this.values.set(key,structuredClone(value)) }
  async list(opts={}) { return new Map([...this.values].filter(([key])=>key.startsWith(opts.prefix??''))) }
}
test('batch is owner-only and never exposed to subscription credentials',()=>{
  assert.equal(gatewayTool('legacy','repository_stage_changes').annotations.readOnlyHint,false)
  assert.equal(gatewayTool('subscription-readonly','repository_stage_changes'),undefined)
  assert.equal(gatewayTool('subscription-write-bounded','repository_stage_changes'),undefined)
})
test('one exact multi-file approval is staged, duplicate paths and stale hashes fail without writes',async t=>{
  const storage=new Storage()
  const store=new ApprovalStore({storage})
  const env={APPROVALS:{idFromName:n=>n,get:()=>({fetch:(input,init)=>store.fetch(new Request(input,init))})}}
  const original=globalThis.fetch
  const sha='a'.repeat(40)
  globalThis.fetch=async (input,init)=>{
    const req=new Request(input,init)
    assert.equal(req.method,'GET')
    if(req.url.includes('/branches/')) return Response.json({name:'agent/batch-test',protected:false,commit:{sha}})
    if(req.url.includes('/contents/')) return new Response(null,{status:404})
    throw Error('Unexpected request')
  }
  t.after(()=>{globalThis.fetch=original})
  const args={project_id:'bestcode',branch:'agent/batch-test',expected_branch_head_sha:sha,title:'Two related files',summary:'Review changes',changes:[{path:'docs/a.md',expected_old_hash:'absent',content:'A'},{path:'docs/b.md',expected_old_hash:'absent',content:'B'}]}
  const call=changes=>executeSafeWriteMcpTool('repository_stage_changes',{...args,changes},'test-token',env)
  const result=await call(args.changes)
  assert.equal(result.structuredContent.ok,true)
  const op=await storage.get('operation:'+result.structuredContent.operation_id)
  assert.equal(op.status,'pending_approval')
  assert.equal(op.changes.length,2)
  assert.equal(op.base_context_sha,sha)
  assert.equal((await call([args.changes[0],args.changes[0]])).structuredContent.ok,false)
  assert.equal((await call([{...args.changes[0],expected_old_hash:'b'.repeat(40)}])).structuredContent.ok,false)
  assert.equal([...storage.values.keys()].filter(k=>k.startsWith('operation:')).length,1)
})

test('batch staging gate marks the operation approval-required',()=>{
  assert.equal(gatewayTool('legacy','repository_stage_changes')._meta['bestcode/safetyClass'],'approval-required')
})
