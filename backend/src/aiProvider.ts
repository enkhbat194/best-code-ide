import type { Env } from './types'
import { resolveSecret } from './utils'

export type AiProvider = 'nvidia' | 'deepseek'
const providers = {
  nvidia: {
    endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
    model: 'nvidia/nemotron-3-ultra-550b-a55b',
    secret: 'NVIDIA_API_KEY',
    paid: false,
  },
  deepseek: {
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
    secret: 'DEEPSEEK_API_KEY',
    paid: true,
  },
} as const

export class AiProviderError extends Error {
  constructor(public readonly status: number, message: string) { super(message) }
}

export function providerStatus(env: Env) {
  return (['nvidia', 'deepseek'] as const).map(id => ({
    id, model: providers[id].model,
    configured: Boolean(resolveSecret(env, providers[id].secret)),
    paid: providers[id].paid,
    enabled: id === 'nvidia' || env.ALLOW_PAID_AI === 'true',
    tool_calling: true, streaming: true,
  }))
}

export function selectProvider(env: Env, id: unknown, paidConsent: unknown) {
  const selected = id === undefined ? 'nvidia' : id
  if (selected !== 'nvidia' && selected !== 'deepseek') {
    throw new AiProviderError(400, 'AI_PROVIDER_NOT_ALLOWED')
  }
  const config = providers[selected]
  if (config.paid && (env.ALLOW_PAID_AI !== 'true' || paidConsent !== true)) {
    throw new AiProviderError(403, 'PAID_AI_DISABLED: explicit owner consent and server opt-in required')
  }
  const key = resolveSecret(env, config.secret)
  if (!key) throw new AiProviderError(503, 'AI_PROVIDER_NOT_CONFIGURED: ' + selected)
  return { id: selected, config, key }
}

export async function requestAi(
  env: Env, input: { provider?: unknown; allow_paid?: unknown; messages: unknown[]; tools?: readonly unknown[]; stream: boolean },
  signal?: AbortSignal,
): Promise<Response> {
  const { id, config, key } = selectProvider(env, input.provider, input.allow_paid)
  const payload = {
    model: config.model,
    messages: input.messages,
    ...(input.tools?.length ? { tools: input.tools, tool_choice: 'auto' } : {}),
    stream: input.stream,
    max_tokens: 4096,
    ...(id === 'nvidia' ? {
      temperature: 1,
      top_p: 0.95,
      chat_template_kwargs: input.tools?.length
        ? { enable_thinking: true, force_nonempty_content: true }
        : { enable_thinking: false },
    } : {}),
  }
  let response: Response
  try {
    response = await fetch(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: input.stream ? 'text/event-stream' : 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(payload),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
      // Do not forward credentials across redirects. Manual is supported by older Workers runtimes.
      redirect: 'manual',
    })
  } catch {
    throw new AiProviderError(502, 'AI_PROVIDER_UNREACHABLE: ' + id)
  }
  if (!response.ok) {
    // Never reflect upstream response bodies: they may contain credentials or private data.
    await response.body?.cancel().catch(() => {})
    const status = response.status
    throw new AiProviderError(status === 429 ? 429 : status === 402 ? 402 : 502,
      'AI_PROVIDER_ERROR: ' + id + ' HTTP ' + status + '; no automatic fallback')
  }
  return response
}
