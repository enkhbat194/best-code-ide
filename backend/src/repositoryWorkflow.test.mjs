import assert from 'node:assert/strict'
import test from 'node:test'
import { matchesApprovedEvidence } from './repositoryWorkflow.ts'
test('only exact approved commit, operation, workflow and successful run qualify', () => {
  const sha = 'a'.repeat(40)
  const op = { operation_id:'operation1', project_id:'bestcode', branch:'agent/test', prepared_commit_sha:sha, pushed_at:'2026-07-25T00:00:00Z' }
  const task = { operation_id:op.operation_id, project_id:op.project_id, branch:op.branch, kind:'build', workflow:'validate.yml', expected_head_sha:sha, run_head_sha:sha, status:'completed', conclusion:'success', run_id:123, created_at:'2026-07-25T00:00:01Z' }
  assert.equal(matchesApprovedEvidence(task,op,'build','validate.yml'),true)
  for (const patch of [{operation_id:'other'},{run_head_sha:'b'.repeat(40)},{expected_head_sha:undefined},{status:'in_progress'},{conclusion:'failure'},{workflow:'test.yml'},{created_at:'2026-07-24T00:00:00Z'},{run_id:undefined}]) {
    assert.equal(matchesApprovedEvidence({...task,...patch},op,'build','validate.yml'),false)
  }
})
