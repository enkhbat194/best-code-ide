import { CORS_HEADERS, jsonError, jsonResponse } from './utils'
import { AiProviderError, requestAi } from './aiProvider'
import type { Env } from './types'

interface LlmRequestBody {
  messages: unknown[]
  tools?: unknown[]
  stream?: boolean
  provider?: unknown
  allow_paid?: unknown
}

export async function handleLlm(req: Request, env: Env): Promise<Response> {
  let body: LlmRequestBody
  try {
    body = await req.json()
  } catch { return jsonError('Invalid JSON body') }
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
    return jsonError('messages must be a non-empty array')
  }
  if (body.messages.length > 200) return jsonError('Too many messages')
  if (body.tools !== undefined && (!Array.isArray(body.tools) || body.tools.length > 64)) return jsonError('tools must be an array of at most 64 entries')
  try {
    const res = await requestAi(env, { provider: body.provider, allow_paid: body.allow_paid,
      messages: body.messages, tools: body.tools, stream: body.stream === true }, req.signal)
    if (body.stream === true) {
      if (!res.body || !res.headers.get('Content-Type')?.includes('text/event-stream')) return jsonError('AI_PROVIDER_INVALID_STREAM', 502)
      return new Response(res.body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', ...CORS_HEADERS } })
    }
    const data = await res.json() as { choices?: { message?: unknown }[] }
    if (!data.choices?.[0]?.message) return jsonError('AI_PROVIDER_INVALID_RESPONSE', 502)
    return jsonResponse({ message: data.choices[0].message })
  } catch (error) {
    return error instanceof AiProviderError ? jsonError(error.message, error.status) : jsonError('AI_PROVIDER_INVALID_RESPONSE', 502)
  }
}
