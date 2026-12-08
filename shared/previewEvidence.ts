// Observation only: a sandboxed page can emit its own events. Never use this as CI or release approval.
export const PREVIEW_MAX_ATTEMPTS = 3
export const PREVIEW_LEASE_MS = 120_000
export type PreviewOutcome = 'observed' | 'runtime_error' | 'build_error' | 'timeout' | 'cancelled' | 'interrupted'
export type PreviewAttempt = { attempt_id: string; fingerprint: string; started_at: number; finished_at?: number; outcome?: PreviewOutcome; errors?: number; warnings?: number }
export type PreviewJob = { job_id: string; scope_hash: string; attempts: PreviewAttempt[]; updated_at: number }
export type PreviewCommand = { command: 'begin'; scope_hash: string; attempt_id: string; fingerprint: string } | { command: 'finish'; attempt_id: string; outcome: Exclude<PreviewOutcome,'interrupted'>; errors: number; warnings: number }
const hash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
export const previewId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value)
const outcomes = new Set(['observed','runtime_error','build_error','timeout','cancelled'])
const count = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 100
export function applyPreviewCommand(current: PreviewJob | null, jobId: string, input: unknown, now: number): PreviewJob {
  if (!previewId(jobId) || !input || typeof input !== 'object' || Array.isArray(input)) throw Error('INVALID_PREVIEW_COMMAND')
  const c = input as Record<string,unknown>
  if (!previewId(c.attempt_id)) throw Error('INVALID_PREVIEW_ATTEMPT')
  if (c.command === 'begin') {
    if (Object.keys(c).some(k=>!['command','scope_hash','attempt_id','fingerprint'].includes(k)) || !hash(c.scope_hash) || !hash(c.fingerprint)) throw Error('INVALID_PREVIEW_SCOPE')
    const job: PreviewJob = structuredClone(current ?? { job_id:jobId, scope_hash:c.scope_hash, attempts:[], updated_at:now })
    if (job.scope_hash !== c.scope_hash) throw Error('PREVIEW_SCOPE_CONFLICT')
    const last = job.attempts.at(-1)
    const replay = job.attempts.find(a=>a.attempt_id===c.attempt_id)
    if (replay) {
      if (replay.fingerprint !== c.fingerprint) throw Error('PREVIEW_ATTEMPT_CONFLICT')
      return job
    }
    if (last && !last.outcome) {
      if (now - last.started_at < PREVIEW_LEASE_MS) throw Error('PREVIEW_ATTEMPT_ACTIVE')
      last.outcome='interrupted'; last.finished_at=now
    }
    if (job.attempts.length >= PREVIEW_MAX_ATTEMPTS) throw Error('PREVIEW_ATTEMPT_LIMIT')
    if (last?.outcome === 'observed') throw Error('PREVIEW_ALREADY_OBSERVED')
    if (last && last.fingerprint === c.fingerprint && ['runtime_error','build_error'].includes(last.outcome ?? '')) throw Error('PREVIEW_SOURCE_UNCHANGED')
    job.attempts.push({attempt_id:c.attempt_id,fingerprint:c.fingerprint,started_at:now})
    job.updated_at=now
    return job
  }
  if (c.command !== 'finish' || Object.keys(c).some(k=>!['command','attempt_id','outcome','errors','warnings'].includes(k)) || (typeof c.outcome !== 'string' || !outcomes.has(c.outcome)) || !count(c.errors) || !count(c.warnings)) throw Error('INVALID_PREVIEW_RESULT')
  if (!current) throw Error('PREVIEW_NOT_FOUND')
  const job=structuredClone(current)
  const last=job.attempts.at(-1)
  if (!last || last.attempt_id!==c.attempt_id) throw Error('PREVIEW_ATTEMPT_CONFLICT')
  if (last.outcome) {
    if (last.outcome===c.outcome && last.errors===c.errors && last.warnings===c.warnings) return job
    throw Error('PREVIEW_ALREADY_FINISHED')
  }
  if (now-last.started_at >= PREVIEW_LEASE_MS) throw Error('PREVIEW_ATTEMPT_EXPIRED')
  if (c.outcome==='observed' && c.errors!==0) throw Error('PREVIEW_RESULT_CONFLICT')
  last.outcome=c.outcome as PreviewOutcome; last.errors=c.errors; last.warnings=c.warnings; last.finished_at=now
  job.updated_at=now
  return job
}

export type PreviewLine = { level: 'log'|'info'|'warn'|'error'|'ready'; text: string }
export function parsePreviewMessage(value: unknown, runId?: string): PreviewLine | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const data = value as Record<string,unknown>
  if (data.source !== 'codeide-preview' || (runId !== undefined && data.run_id !== runId)) return null
  if ((typeof data.level !== 'string' || !['log','info','warn','error','ready'].includes(data.level)) || typeof data.text !== 'string') return null
  return { level:data.level as PreviewLine['level'], text:data.text.slice(0,1000) }
}
