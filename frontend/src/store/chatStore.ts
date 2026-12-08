import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ChatAttachmentReference, ChatMessage, ToolCall } from '../types'
import { runLocalAgent } from '../lib/localAgent'
import { useSettingsStore } from './settingsStore'
import { getActiveWorkspace } from '../lib/fs'

interface ChatState {
  messages: ChatMessage[]
  workspaceId: string
  archivedChats: Record<string,{messages:ChatMessage[];recovery:ChatState['recovery']}>
  selectChatWorkspace: (id:string)=>void
  isSending: boolean
  error: string | null
  progress: string
  step: number
  recovery: { goal: string; owner: string; repo: string; branch: string; assistantId: string; status: 'running' | 'interrupted' } | null
  resume: () => Promise<boolean>
  send: (text: string, attachments?: ChatAttachmentReference[]) => Promise<boolean>
  stop: () => void
  clear: () => void
}

function newId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

// Kept outside the store: an AbortController is not serializable state.
let activeController: AbortController | null = null

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      messages: [],
      workspaceId:'legacy',archivedChats:{},
      selectChatWorkspace: id=>{
        const state=get()
        if(id===state.workspaceId)return
        if(state.isSending)throw Error('Stop the current AI task before switching projects')
        const archivedChats={...state.archivedChats,[state.workspaceId]:{messages:state.messages,recovery:state.recovery}}
        const target=archivedChats[id]
        delete archivedChats[id]
        set({workspaceId:id,archivedChats,messages:target?.messages??[],recovery:target?.recovery??null,error:null,progress:'',step:0})
      },
      isSending: false,
      error: null,
      progress: '', step:0, recovery:null,

      clear: () => { if (!get().isSending) set({ messages: [], error: null, recovery:null }) },
      resume: async () => {
        const saved = get().recovery
        if (!saved || get().isSending) return false
        const scope = useSettingsStore.getState()
        if (scope.owner !== saved.owner || scope.repo !== saved.repo || scope.branch !== saved.branch) {
          set({error:'Өмнөх ажлын repository болон branch-ийг сонгоно уу.'});return false
        }
        const prior = get().messages.find(m=>m.id===saved.assistantId)
        const evidence = (prior?.toolCalls ?? []).map(t=>({name:t.name,status:t.status,path:typeof t.args.path==='string'?t.args.path:undefined})).slice(-24)
        const pending = get().send('Өмнөх тасарсан ажлыг үргэлжлүүл. Бодит файл, branch, approval төлөвийг дахин уншиж шалга. Өмнөх үйлдлийг сохроор давтахгүй. Анхны зорилго: '+saved.goal+'\nӨмнөх tool төлөв (баталгаажуулах шаардлагатай): '+JSON.stringify(evidence))
        const next = get().recovery
        if (get().isSending && next) set({recovery:{...next,goal:saved.goal}})
        return pending
      },

      stop: () => {
        activeController?.abort()
      },

      send: async (text, attachments = []) => {
        if(get().workspaceId!==getActiveWorkspace().id)get().selectChatWorkspace(getActiveWorkspace().id)
        const trimmed = text.trim()
        if ((!trimmed && attachments.length === 0) || get().isSending) return false

        const settings = useSettingsStore.getState()
        if (!settings.backendUrl || !settings.authToken) {
          set({ error: 'Settings tab-с backend URL болон token-оо тохируулна уу.' })
          return false
        }

        const visibleContent = trimmed || 'Хавсралт илгээв.'
        const userMsg: ChatMessage = {
          id: newId(),
          role: 'user',
          content: visibleContent,
          attachments,
          createdAt: Date.now(),
        }
        const assistantMsg: ChatMessage = {
          id: newId(),
          role: 'assistant',
          content: '',
          attachments,
          toolCalls: [],
          createdAt: Date.now(),
        }

        const history = [...get().messages, userMsg]
          .filter((message) => message.role !== 'tool' && (message.content.trim() || message.attachments?.length))
          .map((message) => ({
            role: message.role as 'user' | 'assistant',
            content: message.content,
            attachments: message.role === 'user' ? message.attachments : undefined,
          }))

        set((state) => ({ messages: [...state.messages, userMsg, assistantMsg], isSending: true, error: null, progress:'Даалгавар хүлээн авлаа',step:0,recovery:{goal:visibleContent,owner:settings.owner,repo:settings.repo,branch:settings.branch,assistantId:assistantMsg.id,status:'running'} }))

        const patchAssistant = (updater: (message: ChatMessage) => ChatMessage) => {
          set((state) => {
            const messages = [...state.messages]
            const index = messages.findIndex((message) => message.id === assistantMsg.id)
            if (index === -1) return state
            messages[index] = updater({ ...messages[index] })
            return { ...state, messages }
          })
        }

        const controller = new AbortController()
        activeController = controller

        let completed = false
        try {
          await runLocalAgent(history, (event) => {
            if (event.type === 'progress') {
              set({progress:event.message,step:event.step})
            } else if (event.type === 'text_delta') {
              patchAssistant((message) => ({ ...message, content: message.content + event.delta }))
            } else if (event.type === 'tool_call') {
              set({progress:'Хэрэгсэл ажиллаж байна: '+event.name})
              patchAssistant((message) => {
                const toolCalls: ToolCall[] = message.toolCalls ? [...message.toolCalls] : []
                toolCalls.push({ id: event.id, name: event.name, args: event.args, status: 'running' })
                return { ...message, toolCalls }
              })
            } else if (event.type === 'tool_result') {
              set({progress:event.error?'Хэрэгсэл алдаа буцаалаа':'Хэрэгслийн хариу ирлээ'})
              patchAssistant((message) => {
                const toolCalls: ToolCall[] = message.toolCalls ? [...message.toolCalls] : []
                const index = toolCalls.findIndex((toolCall) => toolCall.id === event.id)
                if (index !== -1) {
                  toolCalls[index] = {
                    ...toolCalls[index],
                    status: event.error ? 'error' : 'done',
                    result: event.result,
                  }
                }
                return { ...message, toolCalls }
              })
            } else if (event.type === 'error') {
              set({ error: event.message })
            }
          }, controller.signal)
          completed = !controller.signal.aborted && !get().error
        } catch (err) {
          if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            patchAssistant((message) => ({
              ...message,
              content: message.content ? `${message.content}\n\n_(зогсоолоо)_` : '_(зогсоолоо)_',
            }))
          } else {
            set({ error: err instanceof Error ? err.message : String(err) })
          }
        } finally {
          if (activeController === controller) activeController = null
          set((state) => ({ isSending:false,progress:completed?'Хариу дууслаа':'Ажил тасарсан',recovery:completed?null:state.recovery?{...state.recovery,status:'interrupted'}:null,messages:state.messages.filter(message => message.role !== 'assistant' || Boolean(message.content.trim() || message.toolCalls?.length || message.attachments?.length)) }))
        }
        return true
      },
    }),
    { name: 'codeide-chat', partialize: (state) => ({ messages: state.messages, recovery:state.recovery,workspaceId:state.workspaceId,archivedChats:state.archivedChats }), onRehydrateStorage:()=>state=>{if(state)state.selectChatWorkspace(getActiveWorkspace().id)} },
  ),
)
