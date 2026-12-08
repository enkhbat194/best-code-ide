import { useSettingsStore } from '../store/settingsStore'

interface ToolResponse {
  result: string
  branch?: string
}

interface ActionError {
  code: string
  message: string
  retryable: boolean
  action_required: string
}

interface ActionEnvelope<T> {
  ok: boolean
  operation_id: string
  status: string
  project_id?: string
  branch?: string
  approval_required?: boolean
  result?: T
  error?: ActionError
}

export type ReleaseIntegrityStatus = 'verified_main' | 'stale_main' | 'preview_build' | 'unverified'

export interface ReleaseIntegrity {
  ok: true
  checked_at: string
  policy: {
    master_version: string
    rule: string
    production_branch: string
  }
  integrity: {
    status: ReleaseIntegrityStatus
    production_ready: boolean
    reason: string
  }
  client: {
    branch: string | null
    sha: string | null
    build_id: string | null
    environment: string | null
  }
  repository: {
    full_name: string
    default_branch: string
    configured_branch: string
    main_sha: string
  }
  backend: {
    build: string
    version_id: string | null
    version_tag: string | null
    created_at: string | null
  }
}

interface ProjectListItem {
  id: string
  repository: string
}

export interface RepositoryBranch {
  name: string
  sha: string
  protected: boolean
  default: boolean
}

export interface BranchDeletionResult {
  branch: string
  sha?: string
  deleted_sha?: string
  completed_at?: string | null
  next_action?: string
}

export interface ApprovalChange {
  action: 'create' | 'update' | 'delete'
  path: string
  base_sha: string | null
  diff: string
  diff_truncated?: boolean
}

export interface ApprovalOperation {
  operation_id: string
  project_id: string
  repository: { owner: string; repo: string; full_name: string }
  branch: string
  title: string
  summary: string
  status:
    | 'pending_approval'
    | 'approved'
    | 'rejected'
    | 'cancelled'
    | 'expired'
    | 'superseded'
    | 'commit_prepared'
    | 'pushed'
    | 'pull_request_opened'
    | 'completed'
  approval_required: true
  immutable_review?: boolean
  risk: 'normal' | 'high'
  risk_reasons: string[]
  changes: ApprovalChange[]
  created_at: string
  updated_at: string
  expires_at: string
  base_context_sha?: string
  decided_at?: string
  decision?: 'approved' | 'rejected'
  decision_actor?: string
  expired_at?: string
  superseded_at?: string
  superseded_reason?: string
  prepared_commit_sha?: string
  prepared_commit_url?: string
  pushed_at?: string
  pr_number?: number
  pr_url?: string
  completed_at?: string
}

export interface RepositoryTask {
  task_id: string
  kind: 'build' | 'test' | 'deployment'
  project_id: string
  operation_id: string | null
  repository: { owner: string; repo: string; full_name: string }
  branch: string
  workflow: string
  expected_head_sha?: string | null
  run_head_sha?: string | null
  status: 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled'
  conclusion: string | null
  run_id: number | null
  run_url: string | null
  created_at: string
  updated_at: string
  started_at: string | null
  completed_at: string | null
  error: string | null
}

export interface TaskLogs {
  task: RepositoryTask
  jobs: { id: number; name: string; status: string; conclusion: string | null }[]
  content: string
  next_offset: number | null
  total_chars: number
}

function settings() {
  const value = useSettingsStore.getState()
  if (!value.isConfigured()) throw new Error('Backend, token, owner, repo, branch тохируулаагүй байна')
  return value
}

async function rawRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const { backendUrl, authToken } = settings()
  const res = await fetch(`${backendUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      ...(init?.headers ?? {}),
    },
  })
  const text = await res.text()
  if (!res.ok) {
    let message = text
    try {
      const payload = JSON.parse(text) as { error?: string }
      message = payload.error || text
    } catch {
      // Keep the bounded plain-text upstream error.
    }
    throw new Error(message || `Backend error ${res.status}`)
  }
  return JSON.parse(text) as T
}

async function request(path: string, init?: RequestInit): Promise<ToolResponse> {
  return rawRequest<ToolResponse>(path, init)
}

async function actionRequest<T>(name: string, body: Record<string, unknown>): Promise<ActionEnvelope<T>> {
  const payload = await rawRequest<ActionEnvelope<T>>(`/api/actions/${encodeURIComponent(name)}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (!payload.ok || !payload.result) {
    const error = payload.error
    throw new Error(error ? `${error.code}: ${error.message} ${error.action_required}` : `${name} failed`)
  }
  return payload
}

async function configuredProjectId(): Promise<string> {
  const { owner, repo } = settings()
  const expected = `${owner}/${repo}`.toLowerCase()
  const payload = await actionRequest<{ items: ProjectListItem[] }>('projects_list', { limit: 50 })
  const project = payload.result?.items.find((item) => item.repository.toLowerCase() === expected)
  if (!project) throw new Error(`BestCode project registry-д ${owner}/${repo} олдсонгүй`)
  return project.id
}

function repoPrefix(): string {
  const { owner, repo } = settings()
  return `/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
}

export async function compareBranches(base: string, head: string): Promise<string> {
  const query = new URLSearchParams({ base, head, branch: head })
  return (await request(`${repoPrefix()}/compare?${query.toString()}`)).result
}

export async function listBranches(): Promise<RepositoryBranch[]> {
  const projectId = await configuredProjectId()
  const payload = await actionRequest<{ items: RepositoryBranch[] }>('repository_list_branches', {
    project_id: projectId,
    limit: 100,
  })
  return payload.result?.items ?? []
}

export async function requestBranchDeletion(branch: string): Promise<ActionEnvelope<BranchDeletionResult>> {
  const projectId = await configuredProjectId()
  return actionRequest<BranchDeletionResult>('repository_delete_branch', {
    project_id: projectId,
    branch,
    title: `Delete repository branch ${branch}`,
    summary: `Branch cleanup audit-аар ангилсан ${branch} branch-ийг SHA-pinned high-risk approval-аар устгах хүсэлт.`,
  })
}

export async function completeBranchDeletion(
  branch: string,
  approvalOperationId: string,
): Promise<ActionEnvelope<BranchDeletionResult>> {
  const projectId = await configuredProjectId()
  return actionRequest<BranchDeletionResult>('repository_delete_branch', {
    project_id: projectId,
    branch,
    approval_operation_id: approvalOperationId,
  })
}

export async function validationStatus(branch: string): Promise<string> {
  const query = new URLSearchParams({ branch })
  return (await request(`${repoPrefix()}/validation?${query.toString()}`)).result
}

export async function waitValidation(branch: string, waitSeconds = 35): Promise<string> {
  const query = new URLSearchParams({ branch, wait_seconds: String(waitSeconds) })
  return (await request(`${repoPrefix()}/validation/wait?${query.toString()}`)).result
}

export async function runValidation(branch: string, waitSeconds = 35): Promise<string> {
  const query = new URLSearchParams({ branch })
  return (
    await request(`${repoPrefix()}/validation?${query.toString()}`, {
      method: 'POST',
      body: JSON.stringify({ branch, wait_seconds: waitSeconds }),
    })
  ).result
}

export async function createDraftPullRequest(input: {
  title: string
  head: string
  base: string
  body?: string
}): Promise<string> {
  const query = new URLSearchParams({ branch: input.head })
  return (
    await request(`${repoPrefix()}/pulls?${query.toString()}`, {
      method: 'POST',
      body: JSON.stringify({ ...input, draft: true }),
    })
  ).result
}

export async function listApprovals(status?: ApprovalOperation['status']): Promise<ApprovalOperation[]> {
  const { owner, repo } = settings()
  const query = new URLSearchParams({ limit: '50' })
  if (status) query.set('status', status)
  const payload = await rawRequest<{ items: ApprovalOperation[] }>(`/api/approvals?${query.toString()}`)
  return payload.items.filter(
    (item) => item.repository.owner.toLowerCase() === owner.toLowerCase() && item.repository.repo.toLowerCase() === repo.toLowerCase(),
  )
}

export async function decideApproval(
  operationId: string,
  decision: 'approved' | 'rejected',
  idempotencyKey: string,
  expectedReviewVersion?: string,
): Promise<ApprovalOperation> {
  return rawRequest<ApprovalOperation>(`/api/approvals/${encodeURIComponent(operationId)}/decision`, {
    method: 'POST',
    body: JSON.stringify({ decision, actor: 'pwa-owner', idempotency_key: idempotencyKey, expected_review_version: expectedReviewVersion }),
  })
}

export async function getApproval(operationId: string): Promise<ApprovalOperation> {
  return rawRequest<ApprovalOperation>(`/api/approvals/${encodeURIComponent(operationId)}`)
}

export async function listRepositoryTasks(): Promise<RepositoryTask[]> {
  const { owner, repo } = settings()
  const payload = await rawRequest<{ items: RepositoryTask[] }>('/api/tasks?limit=50')
  return payload.items.filter(
    (item) => item.repository.owner.toLowerCase() === owner.toLowerCase() && item.repository.repo.toLowerCase() === repo.toLowerCase(),
  )
}

export async function startRepositoryTask(
  kind: 'build' | 'test',
  branch: string,
  operationId?: string,
): Promise<RepositoryTask> {
  const { owner, repo } = settings()
  return rawRequest<RepositoryTask>(`/api/tasks/${kind}`, {
    method: 'POST',
    body: JSON.stringify({ owner, repo, branch, operation_id: operationId }),
  })
}

export async function refreshRepositoryTask(taskId: string): Promise<RepositoryTask> {
  return rawRequest<RepositoryTask>(`/api/tasks/${encodeURIComponent(taskId)}`)
}

export async function readRepositoryTaskLogs(taskId: string, offset = 0): Promise<TaskLogs> {
  const query = new URLSearchParams({ offset: String(offset), limit: '30000' })
  return rawRequest<TaskLogs>(`/api/tasks/${encodeURIComponent(taskId)}/logs?${query.toString()}`)
}

export async function cancelRepositoryTask(taskId: string): Promise<RepositoryTask> {
  return rawRequest<RepositoryTask>(`/api/tasks/${encodeURIComponent(taskId)}/cancel`, { method: 'POST' })
}

export async function getReleaseIntegrity(client: {
  branch: string
  sha: string
  buildId: string
  environment: string
}): Promise<ReleaseIntegrity> {
  const projectId = await configuredProjectId()
  const query = new URLSearchParams({
    project_id: projectId,
    client_branch: client.branch,
    client_sha: client.sha,
    client_build_id: client.buildId,
    client_environment: client.environment,
  })
  return rawRequest<ReleaseIntegrity>(`/api/release?${query.toString()}`)
}

// Explicit allowlist for the PWA agent. Existing owner authentication and backend
// approval rules apply; no direct approval, commit, push, merge or deploy capability.
export type AgentRepoAction = 'repository_tree' | 'repository_read_file' | 'repository_search_code' | 'repository_get_branch' | 'repository_create_branch' | 'repository_apply_patch' | 'repository_stage_changes' | 'repository_status' | 'repository_repair_context'
const agentRepoActions = new Set<AgentRepoAction>(['repository_tree','repository_read_file','repository_search_code','repository_get_branch','repository_create_branch','repository_apply_patch','repository_stage_changes','repository_status','repository_repair_context'])
export async function runAgentRepoAction(name: AgentRepoAction, args: Record<string, unknown>): Promise<string> {
  if (!agentRepoActions.has(name)) throw new Error('Repository action not permitted')
  const { owner, repo, branch } = settings()
  const projectId = await configuredProjectId()
  if (name === 'repository_repair_context') return readRepairContext(projectId, branch, args.operation_id)
  const safeArgs: Record<string, unknown> = { project_id: projectId, branch }
  if (name === 'repository_tree') {
    safeArgs.limit = 100
    if (typeof args.cursor === 'string') safeArgs.cursor = args.cursor
  } else if (name === 'repository_read_file') {
    safeArgs.path = args.path
    safeArgs.line_limit = 100
    if (typeof args.cursor === 'string') safeArgs.cursor = args.cursor
  } else if (name === 'repository_search_code') {
    safeArgs.query = args.query
    safeArgs.limit = 15
  } else if (name === 'repository_create_branch') {
    const target = String(args.name ?? '')
    if (!/^agent\/[a-z0-9][a-z0-9._-]{0,70}$/.test(target)) throw new Error('Use agent/<task> branch')
    if (!window.confirm(`Create working branch ${target} in ${owner}/${repo} from ${branch}? No production changes.`)) throw new Error('Owner declined branch creation')
    safeArgs.name = target
    safeArgs.from_branch = branch
  } else if (name === 'repository_stage_changes') {
    if (!branch.startsWith('agent/')) throw new Error('Select agent/ branch')
    if (!Array.isArray(args.changes) || args.changes.length < 1 || args.changes.length > 8) throw new Error('Provide 1–8 related changes')
    if (typeof args.expected_branch_head_sha !== 'string' || !/^[a-f0-9]{40}$/.test(args.expected_branch_head_sha)) throw new Error('Read exact branch SHA first')
    if (typeof args.title !== 'string' || typeof args.summary !== 'string') throw new Error('Title and summary required')
    if (!window.confirm(`Stage one review for ${args.changes.length} files in ${owner}/${repo}:${branch}? No commit or push.`)) throw new Error('Owner declined staging')
    safeArgs.changes = args.changes
    safeArgs.expected_branch_head_sha = args.expected_branch_head_sha
    safeArgs.title = args.title.slice(0,160)
    safeArgs.summary = args.summary.slice(0,1000)
  } else if (name === 'repository_apply_patch') {
    if (!branch.startsWith('agent/')) throw new Error('Select an agent/ working branch in Settings first')
    if (typeof args.path !== 'string' || typeof args.patch !== 'string' || !args.patch || args.patch.length > 25000) throw new Error('A bounded single-file patch is required')
    if (!window.confirm(`Stage patch for ${owner}/${repo}:${branch}/${args.path}? This only creates a review request.`)) throw new Error('Owner declined staging')
    safeArgs.path = args.path
    safeArgs.patch = args.patch
    const head = await actionRequest<{sha: string}>('repository_get_branch', {project_id: projectId, branch})
    if (!head.result?.sha) throw new Error('Working branch SHA missing')
    safeArgs.expected_branch_head_sha = head.result.sha
    safeArgs.title = 'AI proposed patch: ' + args.path
    safeArgs.summary = typeof args.summary === 'string' ? args.summary.slice(0, 500) : 'Review this proposed patch before delivery.'
  }
  const response = await actionRequest<unknown>(name, safeArgs)
  if (name === 'repository_create_branch' && typeof response.branch === 'string' && response.branch === safeArgs.name) {
    const current = useSettingsStore.getState()
    if (current.owner === owner && current.repo === repo && current.branch === branch) current.setBranch(response.branch)
  }
  // Keep the operation ID and status. Do not claim staged changes were applied.
  return JSON.stringify({ operation_id: response.operation_id, status: response.status, approval_required: response.approval_required, result: response.result })
}

// Owner UI only; this is intentionally not an AI-callable tool.
async function advanceApprovedDeliveryStep(operationId: string): Promise<string> {
  const { owner, repo, branch } = settings()
  const projectId = await configuredProjectId()
  const operation = await getApproval(operationId)
  if (operation.project_id !== projectId || operation.repository.owner !== owner || operation.repository.repo !== repo || operation.branch !== branch || !branch.startsWith('agent/')) throw new Error('Select the exact approved working branch first')
  if (operation.risk_reasons.includes('branch_deletion') || !operation.changes.length) throw new Error('Not a code delivery operation')
  const scope = { project_id: projectId, operation_id: operationId, expected_branch: branch }
  if (operation.status === 'approved') {
    await actionRequest('repository_commit', scope)
    return 'Commit бэлтгэгдсэн. Үргэлжлүүлж push хийнэ.'
  }
  if (operation.status === 'commit_prepared') {
    await actionRequest('repository_push', scope)
    return 'Батлагдсан commit ажлын branch-д push хийгдсэн.'
  }
  if (operation.status === 'pull_request_opened') return 'Draft PR аль хэдийн үүссэн: ' + (operation.pr_url ?? operation.pr_number ?? '')
  if (operation.status !== 'pushed') throw new Error('Owner approval required before delivery')
  if (!operation.prepared_commit_sha) throw new Error('Approved commit SHA missing')
  const existing = await rawRequest<{items: RepositoryTask[]}>('/api/tasks?operation_id=' + encodeURIComponent(operationId) + '&limit=100')
  for (const kind of ['build','test'] as const) {
    const task = existing.items.find(item => item.kind === kind && item.project_id === projectId && item.branch === branch && item.expected_head_sha === operation.prepared_commit_sha)
    if (!task) {
      await actionRequest(kind + '_start', {...scope, branch})
      return kind.toUpperCase() + ' шалгалт эхэлсэн.'
    }
    const current = await refreshRepositoryTask(task.task_id)
    if (current.status === 'failed' || current.status === 'cancelled') throw new Error(kind + ' failed; review logs and stage a new operation')
    if (current.status !== 'completed' || current.conclusion !== 'success') return kind.toUpperCase() + ' шалгалт үргэлжилж байна.'
  }
  const pr = await actionRequest<{url: string}>('repository_create_pull_request', {...scope, draft: true})
  return 'Draft PR үүслээ: ' + (pr.result?.url ?? '')
}

/** Bounded foreground continuation; all actual progress is persisted by the backend. */
export async function advanceApprovedDelivery(operationId: string, onProgress?: (message: string) => void): Promise<string> {
  const initial = settings()
  const stillSame = () => {
    const now = settings()
    return now.owner === initial.owner && now.repo === initial.repo && now.branch === initial.branch && now.backendUrl === initial.backendUrl && now.authToken === initial.authToken
  }
  const run = async () => {
    for (let i = 0; i < 18; i++) {
      if (!stillSame()) throw new Error('Project changed; delivery paused')
      if (document.visibilityState !== 'visible') return 'Ажил хадгалагдсан. Апп нээж үргэлжлүүлнэ үү.'
      const message = await advanceApprovedDeliveryStep(operationId)
      onProgress?.(message)
      const operation = await getApproval(operationId)
      if (operation.status === 'pull_request_opened') return message
      if (message.includes('үргэлжилж байна')) await new Promise(resolve => setTimeout(resolve, 4000))
    }
    return 'Төлөв хадгалагдсан. Үргэлжлүүлэх товчоор дахин эхлүүлнэ.'
  }
  if (navigator.locks) return navigator.locks.request('bestcode-delivery:' + operationId, {ifAvailable:true}, lock => lock ? run() : Promise.resolve('Энэ ажил өөр цонхонд үргэлжилж байна.'))
  return run()
}

// Return only structured, bounded compiler/test diagnostics, never raw CI logs.
async function readRepairContext(projectId: string, branch: string, operationId: unknown): Promise<string> {
  if (typeof operationId !== 'string' || !/^[a-f0-9-]{16,64}$/i.test(operationId)) throw new Error('Operation ID required')
  const op = await getApproval(operationId)
  if (op.project_id !== projectId || op.branch !== branch || op.status !== 'pushed' || !op.prepared_commit_sha) throw new Error('No matching pushed operation')
  const head = await actionRequest<{sha:string}>('repository_get_branch', {project_id:projectId,branch})
  if (head.result?.sha !== op.prepared_commit_sha) throw new Error('Branch changed; inspect current source')
  const tasks = await rawRequest<{items:RepositoryTask[]}>('/api/tasks?operation_id=' + encodeURIComponent(operationId) + '&limit=100')
  const diagnostics: {kind:string; task_id:string; findings:string[]}[] = []
  for (const task of tasks.items.filter(item => item.project_id === projectId && item.branch === branch && item.expected_head_sha === op.prepared_commit_sha && item.status === 'failed' && item.run_head_sha === op.prepared_commit_sha).slice(0,2)) {
    const findings = new Set<string>()
    let offset = 0
    for (let page = 0; page < 6; page++) {
      const log = await readRepositoryTaskLogs(task.task_id, offset)
      for (const line of log.content.split('\n')) {
        const ts = /((?:frontend\/|backend\/|shared\/|src\/)[A-Za-z0-9_./-]+\.(?:tsx?|mjs|js))\((\d+),(\d+)\): error (TS\d+)/.exec(line)
        const test = /\bnot ok (\d+)\s*-/.exec(line)
        const loc = /((?:backend\/|frontend\/|shared\/)[A-Za-z0-9_./-]+\.test\.(?:mjs|ts|js)):(\d+):(\d+)/.exec(line)
        if (ts && !ts[1].includes('..')) findings.add(ts[1] + ':' + ts[2] + ':' + ts[3] + ' ' + ts[4])
        if (test) findings.add('Failed test #' + test[1])
        if (loc && !loc[1].includes('..')) findings.add(loc[1] + ':' + loc[2] + ':' + loc[3])
        if (findings.size >= 30) break
      }
      if (findings.size >= 30 || log.next_offset === null || log.next_offset <= offset) break
      offset = log.next_offset
    }
    diagnostics.push({kind:task.kind,task_id:task.task_id,findings:[...findings]})
  }
  return JSON.stringify({operation_id:operationId, branch, commit_sha:op.prepared_commit_sha, changed_paths:op.changes.map(change=>change.path), diagnostics, next_action:'Inspect source and tests; stage a NEW approval. No automatic commit, retry or merge.'})
}
