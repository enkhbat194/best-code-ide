import { createTask, getApproval, listTasks, updateTask } from './approvalClient'
import type { TaskKind, TaskRecord } from './approvalStore'
import type { ProjectConfig } from './projects'
import { getBranchHead } from './gitDelivery'
import { dispatchWorkflow, getRun } from './workflowRunner'
import type { Env } from './types'

async function deterministicTaskId(projectId: string, operationId: string, kind: string, workflow: string, sha: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([projectId,operationId,kind,workflow,sha])))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('').slice(0,32)
}

export async function startRepositoryWorkflow(env: Env, token: string, project: ProjectConfig, branch: string, kind: TaskKind, workflow: string | undefined, operationId?: string): Promise<TaskRecord> {
  if (branch === 'main' || branch === 'master') throw new Error('PROTECTED_BRANCH: use a working branch')
  if (!workflow) throw new Error(`${kind} workflow is not configured for ${project.id}`)
  let expectedHead: string | undefined
  if (operationId) {
    const operation = await getApproval(env, operationId)
    if (operation.project_id !== project.id || operation.branch !== branch) throw new Error('Operation does not belong to this project and branch')
    if (operation.status !== 'pushed' && operation.status !== 'pull_request_opened') throw new Error('Operation must be pushed before build/test')
    expectedHead = operation.prepared_commit_sha
    if (!expectedHead || !/^[a-f0-9]{40}$/i.test(expectedHead)) throw new Error('Approved commit SHA missing')
    if (await getBranchHead(token, project.owner, project.repo, branch) !== expectedHead) throw new Error('CONTEXT_CONFLICT: branch changed after approved push')
    const previous = await listTasks(env, { projectId: project.id, operationId, kind, limit: 100 })
    const existing = previous.items.find(task => task.branch === branch && task.workflow === workflow && task.expected_head_sha === expectedHead)
    if (existing) return existing
  }
  const now = new Date().toISOString()
  const taskId = operationId ? await deterministicTaskId(project.id, operationId, kind, workflow, expectedHead!) : crypto.randomUUID()
  const task: TaskRecord = {
    task_id: taskId, kind, project_id: project.id,
    ...(operationId ? { operation_id: operationId, expected_head_sha: expectedHead } : {}),
    repository: { owner: project.owner, repo: project.repo, full_name: `${project.owner}/${project.repo}` },
    branch, workflow, status: 'queued', created_at: now, updated_at: now,
  }
  try { await createTask(env, task) } catch (error) {
    if (!operationId) throw error
    const existing = await listTasks(env, { projectId: project.id, operationId, kind, limit: 100 })
    const same = existing.items.find(item => item.task_id === taskId && item.expected_head_sha === expectedHead)
    if (!same) throw error
    return same
  }
  try {
    await dispatchWorkflow(token, project.owner, project.repo, workflow, branch)
    return task
  } catch (error) {
    await updateTask(env, task.task_id, { status: 'failed', completed_at: new Date().toISOString(), error: error instanceof Error ? error.message : String(error) })
    throw error
  }
}

export function matchesApprovedEvidence(task: TaskRecord, operation: { operation_id: string; branch: string; prepared_commit_sha?: string; pushed_at?: string; project_id: string }, kind: TaskKind, workflow: string): boolean {
  return Boolean(operation.prepared_commit_sha && operation.pushed_at &&
    task.project_id === operation.project_id && task.operation_id === operation.operation_id &&
    task.branch === operation.branch && task.kind === kind && task.workflow === workflow &&
    task.expected_head_sha === operation.prepared_commit_sha && task.run_head_sha === operation.prepared_commit_sha &&
    task.status === 'completed' && task.conclusion === 'success' && task.run_id &&
    Date.parse(task.created_at) >= Date.parse(operation.pushed_at))
}

export async function verifyApprovedWorkflow(env: Env, token: string, project: ProjectConfig, operation: Awaited<ReturnType<typeof getApproval>>): Promise<void> {
  if (!operation.prepared_commit_sha || await getBranchHead(token, project.owner, project.repo, operation.branch) !== operation.prepared_commit_sha) throw new Error('CONTEXT_CONFLICT: branch changed after approved push')
  const tasks = await listTasks(env, { projectId: project.id, operationId: operation.operation_id, limit: 100 })
  for (const [kind, workflow] of [['build', project.buildWorkflow], ['test', project.testWorkflow]] as const) {
    if (!workflow) throw new Error(`${kind} workflow is not configured`)
    const task = tasks.items.find(item => matchesApprovedEvidence(item, operation, kind, workflow))
    if (!task?.run_id) throw new Error(`${kind} must be completed successfully for the exact approved commit before creating a pull request`)
    const run = await getRun(token, project.owner, project.repo, task.run_id)
    if (run.head_sha !== operation.prepared_commit_sha || run.head_branch !== operation.branch || run.event !== 'workflow_dispatch' || run.status !== 'completed' || run.conclusion !== 'success') throw new Error('WORKFLOW_SHA_CONFLICT: GitHub evidence no longer matches approval')
  }
  if (await getBranchHead(token, project.owner, project.repo, operation.branch) !== operation.prepared_commit_sha) throw new Error('CONTEXT_CONFLICT: branch changed during verification')
}
