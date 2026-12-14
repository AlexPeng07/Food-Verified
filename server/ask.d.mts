export interface AskSourceLike {
  id: string
  kind: string
  title: string
  snippet: string
  ref: string
  to?: string
}

export function handleAsk(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export const __test__: {
  validateAskBody: (body: unknown) => { question?: string; image?: string | null; error?: string }
  buildRetrievalQuery: (question: string, recognized?: Record<string, unknown> | null) => string
  buildAskMessages: (args: {
    question: string
    sources: AskSourceLike[]
    recognized?: Record<string, unknown> | null
  }) => { role: string; content: string }[]
  ASK_SYSTEM_PROMPT: string
  NO_RESULT_TEXT: string
  searchKnowledge: (query: string, limit?: number) => AskSourceLike[]
  validateCitedAnswer: (
    raw: unknown,
    sources: AskSourceLike[],
  ) =>
    | { ok: true; answer: string; used: number[]; cited: number[]; sources: AskSourceLike[] }
    | { ok: false; error: string }
  buildContext: (sources: AskSourceLike[]) => string
  handleAsk: typeof handleAsk
  deepseekStatus: (env?: Record<string, string | undefined>) => {
    configured: boolean
    askConfigured: boolean
    visionConfigured: boolean
    provider: string
    model: string
    visionModel: string
  }
}
