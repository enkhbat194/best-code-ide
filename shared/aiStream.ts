// Shared fail-closed OpenAI-compatible SSE parser. Never execute a partial tool call.
export interface CompleteToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}
export interface CompleteAssistant {
  role: 'assistant'
  content: string | null
  tool_calls?: CompleteToolCall[]
}
type Slot = { id: string; name: string; arguments: string }
export async function readAiStream(
  body: ReadableStream<Uint8Array>, onDelta: (delta: string) => void,
): Promise<CompleteAssistant> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const slots = new Map<number, Slot>()
  let buffer = '', content = '', finish = '', ended = false
  const line = (raw: string) => {
    const s = raw.trim()
    if (!s.startsWith('data:')) return
    const data = s.slice(5).trim()
    if (!data) return
    if (data === '[DONE]') { ended = true; return }
    if (ended) throw new Error('AI_STREAM_AFTER_END')
    let chunk: {
      error?: unknown
      choices?: { finish_reason?: string | null; delta?: {
        content?: string; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[]
      } }[]
    }
    try { chunk = JSON.parse(data) } catch { throw new Error('AI_STREAM_INVALID_JSON') }
    if (!chunk || chunk.error) throw new Error('AI_STREAM_PROVIDER_ERROR')
    const choice = chunk.choices?.[0]
    if (!choice) return
    if (choice.finish_reason) finish = choice.finish_reason
    const delta = choice.delta
    if (!delta) return
    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content
      onDelta(delta.content)
    }
    for (const call of delta.tool_calls ?? []) {
      if (!Number.isInteger(call.index) || call.index < 0 || call.index >= 32) throw new Error('AI_TOOL_INDEX_INVALID')
      const slot = slots.get(call.index) ?? { id: '', name: '', arguments: '' }
      if (call.id) {
        if (slot.id && slot.id !== call.id) throw new Error('AI_TOOL_ID_CONFLICT')
        slot.id = call.id
      }
      if (call.function?.name) {
        if (slot.name && slot.name !== call.function.name) throw new Error('AI_TOOL_NAME_CONFLICT')
        slot.name = call.function.name
      }
      if (call.function?.arguments) slot.arguments += call.function.arguments
      if (slot.arguments.length > 1_000_000) throw new Error('AI_TOOL_ARGS_TOO_LARGE')
      slots.set(call.index, slot)
    }
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      if (buffer.length > 2_000_000) throw new Error('AI_STREAM_TOO_LARGE')
      let i: number
      while ((i = buffer.indexOf('\n')) !== -1) {
        line(buffer.slice(0, i))
        buffer = buffer.slice(i + 1)
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) line(buffer)
    if (!ended || (finish !== 'stop' && finish !== 'tool_calls')) throw new Error('AI_STREAM_INCOMPLETE')
    if (slots.size && finish !== 'tool_calls') throw new Error('AI_TOOL_FINISH_INVALID')
    if (!slots.size && finish === 'tool_calls') throw new Error('AI_TOOL_MISSING')
    const result: CompleteAssistant = { role: 'assistant', content: content || null }
    const ids = new Set<string>()
    const calls = [...slots.entries()].sort((a, b) => a[0] - b[0]).map(([_, slot]): CompleteToolCall => {
      if (!slot.id || !slot.name || ids.has(slot.id)) throw new Error('AI_TOOL_INVALID')
      ids.add(slot.id)
      let args: unknown
      try { args = JSON.parse(slot.arguments) } catch { throw new Error('AI_TOOL_ARGS_INVALID') }
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('AI_TOOL_ARGS_INVALID')
      return { id: slot.id, type: 'function', function: { name: slot.name, arguments: slot.arguments } }
    })
    if (calls.length) result.tool_calls = calls
    return result
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally { reader.releaseLock() }
}
