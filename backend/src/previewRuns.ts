import { previewRunStore } from './approvalClient'
import { jsonError, withCors } from './utils'
import { previewId } from '../../shared/previewEvidence'
import type { Env } from './types'

// Called strictly after owner authorization in index.ts. No execution or provider calls here.
export async function handlePreviewRuns(req: Request, env: Env, url: URL): Promise<Response | null> {
  if (!url.pathname.startsWith('/api/preview-runs/')) return null
  const id=url.pathname.slice('/api/preview-runs/'.length)
  if (!previewId(id)) return jsonError('INVALID_PREVIEW_ID')
  if (req.method!=='GET' && req.method!=='POST') return jsonError('METHOD_NOT_ALLOWED',405)
  try {
    const body=req.method==='POST' ? await req.text() : undefined
    if (body && body.length>2048) return jsonError('PREVIEW_BODY_TOO_LARGE',413)
    const response=await previewRunStore(env,id,{method:req.method,body})
    const headers=new Headers(response.headers)
    headers.set('Cache-Control','no-store')
    return withCors(new Response(response.body,{status:response.status,headers}))
  } catch { return jsonError('PREVIEW_STORE_UNAVAILABLE',503) }
}
