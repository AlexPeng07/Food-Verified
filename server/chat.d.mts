export interface ChatSourceLike {
  id: string
  kind: string
  title: string
  snippet: string
  ref: string
  to?: string
}

export interface ChatReplyLike {
  reply: string
  used: number[]
  suggestions: string[]
  actions: { label: string; to: string }[]
}

export interface ChatFactsLike {
  message: string
  history: { role: 'user' | 'assistant'; content: string }[]
  context: { profile: Record<string, unknown>; day: Record<string, unknown>; week: Record<string, unknown> } | null
  role: 'user' | 'merchant'
  page: string
  stream: boolean
  error?: string
}

export function handleChat(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export const __test__: {
  validateChatBody: (body: unknown) => ChatFactsLike
  retrieveChatSources: (message: string) => ChatSourceLike[]
  buildChatMessages: (args: {
    message: string
    history: { role: 'user' | 'assistant'; content: string }[]
    context: ChatFactsLike['context']
    page: string
    role: 'user' | 'merchant'
    sources: ChatSourceLike[]
  }) => { role: string; content: string }[]
  buildChatStreamMessages: (args: {
    message: string
    history: { role: 'user' | 'assistant'; content: string }[]
    context: ChatFactsLike['context']
    page: string
    role: 'user' | 'merchant'
    sources: ChatSourceLike[]
  }) => { role: string; content: string }[]
  CHAT_STREAM_SYSTEM_PROMPT: string
  fallbackChat: (args: {
    message: string
    sources: ChatSourceLike[]
    context: ChatFactsLike['context']
    role: 'user' | 'merchant'
  }) => ChatReplyLike
  validateChatOutput: (raw: unknown, fallback: ChatReplyLike, sources: ChatSourceLike[], role?: 'user' | 'merchant') => ChatReplyLike
  handleChat: typeof handleChat
  CHAT_TARGETS: Record<'user' | 'merchant', [string, string][]>
  CHAT_SYSTEM_PROMPT: string
  deepseekStatus: (env?: Record<string, string | undefined>) => {
    configured: boolean
    askConfigured: boolean
    visionConfigured: boolean
    provider: string
    model: string
    visionModel: string
  }
}
