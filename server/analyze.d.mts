export interface AnalyzeInsightLike {
  title: string
  text: string
}

export interface AnalyzeActionLike {
  label: string
  to: string
}

export interface AnalyzeOutputLike {
  headline: string
  summary: string
  insights: AnalyzeInsightLike[]
  actions: AnalyzeActionLike[]
  answer?: string
}

export interface AnalyzeFactsLike {
  profile: {
    stage: 'adult' | 'minor' | 'special'
    bmiBand: string
    goal: string
    activity: string
    energy: number | null
    protein: [number, number] | null
    fat: [number, number] | null
    carb: [number, number] | null
    fiberTarget: number
    sodiumMax: number
  }
  day: {
    date: string
    items: number
    kcal: number
    protein: number | null
    fat: number | null
    carb: number | null
    fiber: number | null
    sodium: number | null
    meals: { slot: string; kcal: number }[]
    topEnergy: { name: string; kcal: number }[]
    topSodium: { name: string; mg: number }[]
    gaps: { nutrient: string; gap: number; unit: string; foods: { name: string; grams: number }[] }[]
    unmatched: number
  }
  week: {
    recordedDays: number
    avgKcal: number | null
    avgProtein: number | null
    avgSodium: number | null
    sodiumDays: number
    sodiumInDays: number
  }
  question: string
  refresh: boolean
}

export function handleAnalyze(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export const __test__: {
  validateAnalyzeBody: (body: unknown) => AnalyzeFactsLike & { error?: string }
  buildAnalyzeMessages: (facts: AnalyzeFactsLike) => { role: string; content: string }[]
  validateAnalyzeOutput: (raw: unknown, fallback: AnalyzeOutputLike, question?: string) => AnalyzeOutputLike
  fallbackAnalysis: (facts: AnalyzeFactsLike) => AnalyzeOutputLike
  handleAnalyze: typeof handleAnalyze
  ANALYSIS_TARGETS: [string, string][]
  ANALYZE_SYSTEM_PROMPT: string
  deepseekStatus: (env?: Record<string, string | undefined>) => {
    configured: boolean
    askConfigured: boolean
    visionConfigured: boolean
    provider: string
    model: string
    visionModel: string
  }
}
