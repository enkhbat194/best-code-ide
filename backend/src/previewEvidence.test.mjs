import test from 'node:test'
import assert from 'node:assert/strict'
import { applyPreviewCommand, parsePreviewMessage, PREVIEW_LEASE_MS } from '../../shared/previewEvidence.ts'
const id='11111111-1111-1111-1111-111111111111'
const scope='a'.repeat(64)
const attempt=n=>String(n).repeat(8)+'-1111-1111-1111-111111111111'
const begin=(n,fp='b')=>({command:'begin',attempt_id:attempt(n),scope_hash:scope,fingerprint:fp.repeat(64)})
const finish=(n,outcome='runtime_error',errors=1)=>({command:'finish',attempt_id:attempt(n),outcome,errors,warnings:0})
test('preview checkpoints reject active, stale, unchanged and cross-scope attempts; maximum three',()=>{
  let job=applyPreviewCommand(null,id,begin(1),1000)
  assert.deepEqual(applyPreviewCommand(job,id,begin(1),1001),job)
  assert.throws(()=>applyPreviewCommand(job,id,begin(2),1001),/ACTIVE/)
  assert.throws(()=>applyPreviewCommand(job,id,{...begin(2),scope_hash:'c'.repeat(64)},1001),/SCOPE/)
  job=applyPreviewCommand(job,id,finish(1),1002)
  assert.throws(()=>applyPreviewCommand(job,id,begin(2),1003),/UNCHANGED/)
  job=applyPreviewCommand(job,id,begin(2,'c'),1004)
  job=applyPreviewCommand(job,id,begin(3,'d'),1004+PREVIEW_LEASE_MS)
  assert.equal(job.attempts[1].outcome,'interrupted')
  assert.throws(()=>applyPreviewCommand(job,id,finish(2),1005+PREVIEW_LEASE_MS),/CONFLICT/)
  job=applyPreviewCommand(job,id,finish(3,'observed',0),1006+PREVIEW_LEASE_MS)
  assert.throws(()=>applyPreviewCommand(job,id,begin(4,'e'),1007+PREVIEW_LEASE_MS),/LIMIT/)
})
test('preview state does not accept raw code/logs or success with errors',()=>{
  const job=applyPreviewCommand(null,id,begin(1),1000)
  assert.throws(()=>applyPreviewCommand(job,id,{...finish(1),logs:['secret']},1001),/INVALID/)
  assert.throws(()=>applyPreviewCommand(job,id,finish(1,'observed',1),1001),/CONFLICT/)
  assert.throws(()=>applyPreviewCommand(job,id,finish(1),1000+PREVIEW_LEASE_MS),/EXPIRED/)
})
test('runtime messages require correct run ID, known level and bounded string',()=>{
  const data={source:'codeide-preview',run_id:id,level:'error',text:'a'.repeat(2000)}
  assert.equal(parsePreviewMessage(data,id).text.length,1000)
  assert.equal(parsePreviewMessage(data,'wrong'),null)
  assert.equal(parsePreviewMessage({...data,level:'execute'},id),null)
  assert.equal(parsePreviewMessage({...data,text:{}},id),null)
})
