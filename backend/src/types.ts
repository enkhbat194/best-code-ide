export interface WorkersAiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>
}

export interface Env {
  DEEPSEEK_API_KEY?: string
  NVIDIA_API_KEY?: string
  ALLOW_PAID_AI?: string
  GITHUB_TOKEN: string
  AUTH_TOKEN: string
  PROJECTS_JSON?: string
  MCP_ALLOWED_ORIGINS?: string
  CORS_ALLOWED_ORIGINS?: string
  ENABLE_LEGACY_AGENT?: string
  ENABLE_LEGACY_REST_WRITES?: string
  REQUIRE_APPROVALS?: string
  MAX_REQUEST_BYTES?: string
  MAX_CHAT_REQUEST_BYTES?: string
  MAX_FILE_REQUEST_BYTES?: string
  MAX_WORKSPACE_REQUEST_BYTES?: string
  MAX_ASSET_BYTES?: string
  ASSET_BUCKET?: R2Bucket
  AI?: WorkersAiBinding
  VISION_PROCESSOR_MODE?: string
  VISION_PROCESSOR_VERSION?: string
  VISION_MAX_IMAGE_BYTES?: string
  VISION_MAX_IMAGE_WIDTH?: string
  VISION_MAX_IMAGE_HEIGHT?: string
  VISION_MAX_IMAGE_PIXELS?: string
  VISION_PROCESSOR_TIMEOUT_MS?: string
  RATE_LIMIT_REQUESTS?: string
  OWNER_RATE_LIMIT_REQUESTS?: string
  UNAUTHORIZED_RATE_LIMIT_REQUESTS?: string
  RATE_LIMIT_WINDOW_MS?: string
  CF_VERSION_METADATA?: {
    id: string
    tag?: string
    timestamp: string
  }
  APPROVALS: DurableObjectNamespace
  SECURITY_AUDIT: DurableObjectNamespace
  BRAIN_STORE: DurableObjectNamespace
}

export type Role = 'system' | 'user' | 'assistant' | 'tool'

export interface ToolCallFunction {
  name: string
  arguments: string
}

export interface ToolCall {
  id: string
  type: 'function'
  function: ToolCallFunction
}

export interface ChatCompletionMessage {
  role: Role
  content: string | null
  tool_calls?: ToolCall[]
  tool_call_id?: string
}

export interface RepoContext {
  owner: string
  repo: string
  branch: string
}
