import { readAiStream, type CompleteAssistant } from '../../../shared/aiStream'

export type RequestStage = 'connecting' | 'receiving' | 'retrying'
export class AgentRequestError extends Error {
  readonly retryable: boolean
  constructor(message: string, retryable: boolean) { super(message); this.retryable=retryable }
}
export async function requestAgentTurn(options: {
  url: string; token: string; payload: unknown; retry: boolean; signal?: AbortSignal;
  onStage: (stage: RequestStage, attempt: number) => void; onDelta: (delta: string) => void;
  timeoutMs?: number; retryDelayMs?: number;
}): Promise<CompleteAssistant> {
  const attempts = options.retry ? 3 : 1
  for (let attempt = 1; attempt <= attempts; attempt++) {
    options.signal?.throwIfAborted()
    const controller = new AbortController()
    const abort = () => controller.abort(options.signal?.reason)
    options.signal?.addEventListener('abort', abort, {once:true})
    const timeout = setTimeout(() => controller.abort(new DOMException('AI request deadline','TimeoutError')),options.timeoutMs ?? 135000)
    let visible = false
    try {
      options.onStage('connecting',attempt)
      const response = await fetch(options.url, {
        method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+options.token},
        body:JSON.stringify(options.payload),signal:controller.signal
      })
      if (!response.ok) {
        await response.body?.cancel().catch(()=>{})
        throw new AgentRequestError('AI хүсэлт амжилтгүй (HTTP '+response.status+').', [429,502,503,504].includes(response.status))
      }
      if (!response.body) throw new AgentRequestError('AI хариуны урсгал ирсэнгүй.',true)
      options.onStage('receiving',attempt)
      return await readAiStream(response.body,delta=>{visible=true;options.onDelta(delta)})
    } catch (error) {
      if (options.signal?.aborted) options.signal.throwIfAborted()
      const message = error instanceof Error ? error.message : String(error)
      const retryable = error instanceof AgentRequestError ? error.retryable :
        controller.signal.aborted || error instanceof TypeError || message === 'AI_STREAM_INCOMPLETE'
      if (!retryable || visible || attempt === attempts) {
        if (controller.signal.aborted) throw new Error('AI хариу өгөх хугацаа дууслаа. Хийсэн файлуудаа шалгаад үргэлжлүүлнэ үү.')
        if (error instanceof TypeError) throw new Error('AI холболт тасарлаа. Хийсэн файлуудаа шалгаад үргэлжлүүлнэ үү.')
        throw error
      }
      options.onStage('retrying',attempt)
    } finally {
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort',abort)
    }
    await new Promise<void>((resolve,reject)=>{
      const done=()=>{options.signal?.removeEventListener('abort',cancel);resolve()}
      const timer=setTimeout(done,(options.retryDelayMs ?? 1000)*attempt)
      const cancel=()=>{clearTimeout(timer);options.signal?.removeEventListener('abort',cancel);reject(options.signal?.reason ?? new DOMException('Aborted','AbortError'))}
      options.signal?.addEventListener('abort',cancel,{once:true})
      if(options.signal?.aborted)cancel()
    })
  }
  throw new Error('AI хүсэлт дууссангүй.')
}
