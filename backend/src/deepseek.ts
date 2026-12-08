import type { ChatCompletionMessage, Env } from './types'
import { requestAi } from './aiProvider'
import { toolSchemas } from './tools'
import { readAiStream } from '../../shared/aiStream'

interface StreamCallbacks { onTextDelta: (delta: string) => void }

export async function streamChat(
  env: Env, provider: unknown, allowPaid: unknown,
  messages: ChatCompletionMessage[], callbacks: StreamCallbacks,
): Promise<ChatCompletionMessage> {
  const res = await requestAi(env, { provider, allow_paid: allowPaid, messages, tools: toolSchemas, stream: true })
  if (!res.body || !res.headers.get('Content-Type')?.includes('text/event-stream')) throw new Error('AI_PROVIDER_INVALID_STREAM')
  return readAiStream(res.body, callbacks.onTextDelta)
}
