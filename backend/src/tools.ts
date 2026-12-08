import * as gh from './github'
import * as agentGit from './agentGit'
import type { RepoContext } from './types'

export const toolSchemas = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'List files and folders at one directory path in the selected repository.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Directory path, empty string for repository root' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_tree',
      description: 'List the complete recursive repository tree. Use this first to understand project structure.',
      parameters: { type: 'object', properties: { max_entries: { type: 'number', description: 'Maximum entries to return, default 500' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_code',
      description: 'Search code in the repository by keyword, symbol, error text, or filename fragment.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' }, limit: { type: 'number' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read one file from the selected repository branch.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'File path, e.g. src/App.tsx' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_files',
      description: 'Read up to 12 related files in one call. Prefer this after locating the relevant files.',
      parameters: {
        type: 'object',
        properties: { paths: { type: 'array', items: { type: 'string' } } },
        required: ['paths'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_branches',
      description: 'List repository branches and protection status.',
      parameters: { type: 'object', properties: { limit: { type: 'number' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_branches',
      description: 'Return a unified diff between a base branch and a head branch.',
      parameters: {
        type: 'object',
        properties: { base: { type: 'string' }, head: { type: 'string' } },
        required: ['base', 'head'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_commits',
      description: 'List recent commits, optionally filtered to a path.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, limit: { type: 'number' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wait_validation',
      description: 'Wait for the latest validation run on a branch and return failed job logs. Use after a commit when push-triggered validation is already running.',
      parameters: {
        type: 'object',
        properties: {
          branch: { type: 'string' },
          wait_seconds: { type: 'number', description: 'Wait 0-45 seconds; default 35' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'validation_status',
      description: 'Get recent validate.yml workflow runs for the selected or specified branch.',
      parameters: { type: 'object', properties: { branch: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'validation_details',
      description: 'Get one validation run with its jobs and failed job log excerpts.',
      parameters: {
        type: 'object',
        properties: { run_id: { type: 'number' } },
        required: ['run_id'],
      },
    },
  },
] as const

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function formatValidation(details: agentGit.ValidationDetails | null): string {
  if (!details) return 'No validation run found for this branch.'
  const lines = [
    `Validation ${details.id}: ${details.status}/${details.conclusion ?? '-'} on ${details.branch}`,
    details.url,
  ]
  for (const job of details.jobs) {
    lines.push(`\nJOB ${job.id} ${job.name}: ${job.status}/${job.conclusion ?? '-'}`)
    if (job.failedLog) lines.push(job.failedLog)
  }
  return lines.join('\n')
}

// The legacy agent is strictly read-only. Unknown or historical mutation names
// are rejected before token use or any network request, even if called directly.
const legacyReadTools = new Set<string>(toolSchemas.map(schema => schema.function.name))

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  token: string,
  ctx: RepoContext,
): Promise<string> {
  if (!legacyReadTools.has(name)) throw new Error('LEGACY_MUTATION_DISABLED: use the approval-gated /api/actions workflow')
  if (!token) throw new Error('GITHUB_TOKEN secret is missing')
  const { owner, repo } = ctx

  switch (name) {
    case 'list_files': {
      const path = typeof args.path === 'string' ? args.path : ''
      const entries = await gh.listDir(token, owner, repo, path, ctx.branch)
      if (entries.length === 0) return '(empty directory)'
      return entries.map((entry) => `${entry.type === 'dir' ? 'dir ' : 'file'}  ${entry.path}${entry.type === 'file' ? ` (${entry.size}B)` : ''}`).join('\n')
    }
    case 'list_tree': {
      const max = typeof args.max_entries === 'number' ? Math.min(Math.max(Math.floor(args.max_entries), 1), 2000) : 500
      const entries = await gh.getTree(token, owner, repo, ctx.branch)
      const visible = entries.slice(0, max)
      const lines = visible.map((entry) => `${entry.type === 'tree' ? 'dir ' : 'file'}  ${entry.path}${entry.size ? ` (${entry.size}B)` : ''}`)
      if (entries.length > visible.length) lines.push(`... ${entries.length - visible.length} more entries omitted`)
      return lines.join('\n')
    }
    case 'search_code': {
      const query = String(args.query ?? '')
      const limit = typeof args.limit === 'number' ? args.limit : 20
      const results = await gh.searchCode(token, owner, repo, query, limit)
      if (results.length === 0) return `No matches for: ${query}`
      return results
        .map((result) => {
          const fragments = result.fragments.length > 0 ? `\n${result.fragments.join('\n---\n')}` : ''
          return `${result.path}${fragments}`
        })
        .join('\n\n')
    }
    case 'read_file': {
      const path = String(args.path ?? '')
      const file = await gh.getFile(token, owner, repo, path, ctx.branch)
      if (!file) return `File not found: ${path}`
      return file.content
    }
    case 'read_files': {
      const files = await gh.getFiles(token, owner, repo, asStringArray(args.paths), ctx.branch)
      return files
        .map((file) => `===== ${file.path} =====\n${file.error ? `ERROR: ${file.error}` : file.content ?? ''}`)
        .join('\n\n')
    }
    case 'list_branches': {
      const limit = typeof args.limit === 'number' ? args.limit : 30
      const branches = await gh.listBranches(token, owner, repo, limit)
      return branches.map((item) => `${item.name} ${item.sha.slice(0, 7)}${item.protected ? ' protected' : ''}`).join('\n')
    }
    case 'compare_branches': {
      const base = String(args.base ?? '').trim()
      const head = String(args.head ?? '').trim()
      if (!base || !head) throw new Error('base and head are required')
      const diff = await gh.compareBranches(token, owner, repo, base, head)
      return diff || '(no differences)'
    }
    case 'list_commits': {
      const path = typeof args.path === 'string' ? args.path : undefined
      const limit = typeof args.limit === 'number' ? args.limit : 10
      const commits = await gh.listCommits(token, owner, repo, ctx.branch, path, limit)
      return commits.map((commit) => `${commit.sha.slice(0, 7)} ${commit.message.split('\n')[0]} (${commit.date})`).join('\n')
    }
    case 'wait_validation': {
      const target = typeof args.branch === 'string' && args.branch.trim() ? args.branch.trim() : ctx.branch
      const waitSeconds = typeof args.wait_seconds === 'number' ? args.wait_seconds : 35
      return formatValidation(await agentGit.waitForValidation(token, owner, repo, target, waitSeconds))
    }
    case 'validation_status': {
      const target = typeof args.branch === 'string' && args.branch.trim() ? args.branch.trim() : ctx.branch
      const runs = await gh.listValidationRuns(token, owner, repo, target)
      if (runs.length === 0) return `No validation runs found for ${target}`
      return runs.map((run) => `${run.id} ${run.status}/${run.conclusion ?? '-'} ${run.createdAt} ${run.url}`).join('\n')
    }
    case 'validation_details': {
      const runId = Number(args.run_id)
      if (!Number.isFinite(runId) || runId <= 0) throw new Error('run_id must be a positive number')
      return formatValidation(await agentGit.getValidationDetails(token, owner, repo, runId))
    }
    default:
      throw new Error(`Unknown tool: ${name}`)
  }
}
