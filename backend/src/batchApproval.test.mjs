import assert from 'node:assert/strict'
import test from 'node:test'
import { ApprovalStore } from './approvalStore.ts'
import { executeSafeWriteMcpTool } from './mcpWriteTools.ts'
import { handleApprovals } from './approvals.ts'
import { gatewayTool } from './toolGateway.ts'
class Storage {
  values = new Map()
  async get(key) { return this.values.get(key) }
  async put(key,value) { this.values.set(key,structuredClone(value)) }
  async transaction(fn) { return fn(this) }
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
  assert.equal(op.immutable_review,true)
  assert.equal(op.base_context_sha,sha)
  assert.equal((await call([args.changes[0],args.changes[0]])).structuredContent.ok,false)
  assert.equal((await call([{...args.changes[0],expected_old_hash:'b'.repeat(40)}])).structuredContent.ok,false)
  assert.equal([...storage.values.keys()].filter(k=>k.startsWith('operation:')).length,1)
  const url='https://fixture/api/approvals/'+op.operation_id
  const request=async (method,path='',body)=>handleApprovals(new Request(url+path,{method,...(body?{body:JSON.stringify(body)}:{})}),env,new URL(url+path))
  const review=await (await request('GET')).json()
  assert.equal(review.immutable_review,true)
  assert.equal(review.changes.length,2)
  assert.equal((await request('POST','/decision',{decision:'approved'})).ok,false)
  assert.equal((await request('POST','/decision',{decision:'approved',expected_review_version:'stale'})).ok,false)
  const approved=await request('POST','/decision',{decision:'approved',expected_review_version:review.updated_at})
  assert.equal(approved.ok,true)
  assert.equal((await approved.json()).status,'approved')
  const saved=await storage.get('operation:'+op.operation_id)
  await storage.put('operation:'+op.operation_id,{...saved,status:'pull_request_opened',prepared_commit_sha:sha,prepared_commit_url:'https://fixture/commit',pushed_at:'2026-12-08T00:00:00Z',pr_number:123,pr_url:'https://fixture/pr'})
  const delivered=await (await request('GET')).json()
  assert.equal(delivered.prepared_commit_sha,sha)
  assert.equal(delivered.commit_sha,sha)
  assert.equal(delivered.pr_number,123)
  assert.equal(delivered.pr_url,'https://fixture/pr')
})

test('batch staging gate marks the operation approval-required',()=>{
  assert.equal(gatewayTool('legacy','repository_stage_changes')._meta['bestcode/safetyClass'],'approval-required')
})

test('single-file batch is immutable and cannot be silently amended',async()=>{
  const storage=new Storage(),store=new ApprovalStore({storage})
  const id='11111111-1111-1111-1111-111111111111'
  await storage.put('operation:'+id,{operation_id:id,status:'pending_approval',immutable_review:true,expires_at:'2099-01-01T00:00:00Z',changes:[{action:'create',path:'docs/test.md'}]})
  const response=await store.fetch(new Request('https://approval-store/operations/'+id+'/amend',{method:'POST',body:'{}'}))
  assert.equal(response.status,409)
})

test('legacy single-file approval requires reviewed version and rejects spoofed actor',async()=>{
  const storage=new Storage(),store=new ApprovalStore({storage})
  const id='11111111-1111-1111-1111-111111111112',version='2026-12-08T00:00:00.000Z'
  await storage.put('operation:'+id,{operation_id:id,status:'pending_approval',updated_at:version,expires_at:'2099-01-01T00:00:00Z',changes:[{action:'create',path:'docs/test.md',diff:'+test'}]})
  const decide=body=>store.fetch(new Request('https://approval-store/operations/'+id+'/decision',{method:'POST',body:JSON.stringify({decision:'approved',actor:'spoofed',...body})}))
  assert.equal((await decide({})).status,409)
  assert.equal((await decide({expected_review_version:'stale'})).status,409)
  const res=await decide({expected_review_version:version}); assert.equal(res.status,200);assert.equal((await res.json()).decision_actor,'pwa-owner')
})
