const API = 'https://api.github.com'

function headers(token: string, accept = 'application/vnd.github+json'): HeadersInit {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'best-code-ide-worker',
  }
}

async function request(token: string, path: string, init: RequestInit = {}, accept?: string): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: { ...headers(token, accept), ...(init.headers ?? {}) },
  })
}

function repoPath(owner: string, repo: string): string {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
}

export interface PullRequestResult {
  number: number
  url: string
  state: string
  draft: boolean
}

export async function createPullRequest(
  token: string,
  owner: string,
  repo: string,
  input: { title: string; head: string; base: string; body?: string; draft?: boolean },
): Promise<PullRequestResult> {
  if (input.draft === false) throw new Error('DRAFT_REQUIRED: automated delivery only creates draft PRs')
  const res = await request(token, `${repoPath(owner, repo)}/pulls`, {
    method: 'POST',
    body: JSON.stringify({
      title: input.title,
      head: input.head,
      base: input.base,
      body: input.body ?? '',
      draft: true,
    }),
  })
  if (!res.ok) throw new Error(`Pull request creation failed ${res.status}: ${await res.text()}`)
  const data = (await res.json()) as { number: number; html_url: string; state: string; draft: boolean }
  return { number: data.number, url: data.html_url, state: data.state, draft: data.draft }
}

export interface ValidationJob {
  id: number
  name: string
  status: string
  conclusion: string | null
  failedLog?: string
}

export interface ValidationDetails {
  id: number
  status: string
  conclusion: string | null
  branch: string
  url: string
  createdAt: string
  jobs: ValidationJob[]
}

interface WorkflowRunSummary {
  id: number
  status: string
  conclusion: string | null
  head_branch: string
  html_url: string
  created_at: string
}

async function listValidationRuns(token: string, owner: string, repo: string, branch: string): Promise<WorkflowRunSummary[]> {
  const query = new URLSearchParams({ branch, per_page: '10' })
  const res = await request(token, `${repoPath(owner, repo)}/actions/workflows/validate.yml/runs?${query.toString()}`)
  if (!res.ok) throw new Error(`Validation run lookup failed ${res.status}: ${await res.text()}`)
  const data = (await res.json()) as { workflow_runs?: WorkflowRunSummary[] }
  return data.workflow_runs ?? []
}

async function readFailedJobLog(token: string, owner: string, repo: string, jobId: number): Promise<string> {
  const res = await request(token, `${repoPath(owner, repo)}/actions/jobs/${jobId}/logs`, {}, 'text/plain')
  if (!res.ok) return `Unable to download job log (${res.status})`
  const text = await res.text()
  const lines = text.split('\n')
  const useful = lines.filter((line) => /error|failed|failure|TS\d+|npm ERR|##\[error\]/i.test(line))
  const selected = useful.length > 0 ? useful.slice(-120).join('\n') : lines.slice(-120).join('\n')
  return selected.slice(-14_000)
}

export async function getValidationDetails(
  token: string,
  owner: string,
  repo: string,
  runId: number,
): Promise<ValidationDetails> {
  const runRes = await request(token, `${repoPath(owner, repo)}/actions/runs/${runId}`)
  if (!runRes.ok) throw new Error(`Validation run ${runId} not found: ${runRes.status} ${await runRes.text()}`)
  const run = (await runRes.json()) as WorkflowRunSummary

  const jobsRes = await request(token, `${repoPath(owner, repo)}/actions/runs/${runId}/jobs?per_page=100`)
  if (!jobsRes.ok) throw new Error(`Validation jobs lookup failed ${jobsRes.status}: ${await jobsRes.text()}`)
  const jobsData = (await jobsRes.json()) as {
    jobs?: { id: number; name: string; status: string; conclusion: string | null }[]
  }

  const jobs = await Promise.all(
    (jobsData.jobs ?? []).map(async (job): Promise<ValidationJob> => {
      const failed = job.status === 'completed' && job.conclusion !== 'success' && job.conclusion !== 'skipped'
      return {
        id: job.id,
        name: job.name,
        status: job.status,
        conclusion: job.conclusion,
        failedLog: failed ? await readFailedJobLog(token, owner, repo, job.id) : undefined,
      }
    }),
  )

  return {
    id: run.id,
    status: run.status,
    conclusion: run.conclusion,
    branch: run.head_branch,
    url: run.html_url,
    createdAt: run.created_at,
    jobs,
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Poll the latest validation run on a branch and include failed job logs when it completes. */
export async function waitForValidation(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  timeoutSeconds = 35,
): Promise<ValidationDetails | null> {
  const timeout = Math.min(Math.max(Math.floor(timeoutSeconds), 0), 45) * 1000
  const deadline = Date.now() + timeout
  let latest: WorkflowRunSummary | undefined

  do {
    const runs = await listValidationRuns(token, owner, repo, branch)
    latest = runs[0]
    if (latest?.status === 'completed') return getValidationDetails(token, owner, repo, latest.id)
    if (Date.now() >= deadline) break
    await sleep(3500)
  } while (true)

  return latest ? getValidationDetails(token, owner, repo, latest.id) : null
}
