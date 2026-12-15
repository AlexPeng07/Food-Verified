export interface InterpretItemLike {
  title: string
  text: string
  basis: string
}

export interface InterpretOutputLike {
  overview: string
  items: InterpretItemLike[]
}

export interface InterpretFactsLike {
  name: string
  brand: string
  category: string
  spec: string
  basisType: '100g' | '100ml' | 'serving'
  servingSize: number | null
  servingUnit: 'g' | 'ml'
  basisLabel: string
  ingredientsText: string
  nutrition: Record<string, number>
  claims: string[]
  allergens: string[]
  labelNotes: string
  refresh: boolean
  error?: string
}

export function handleInterpret(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export const __test__: {
  validateInterpretBody: (body: unknown) => InterpretFactsLike
  buildInterpretMessages: (facts: InterpretFactsLike) => { role: string; content: string }[]
  validateInterpretOutput: (raw: unknown, fallback: InterpretOutputLike) => InterpretOutputLike
  localInterpret: (facts: InterpretFactsLike) => InterpretOutputLike
  handleInterpret: typeof handleInterpret
  INTERPRET_SYSTEM_PROMPT: string
  deepseekStatus: (env?: Record<string, string | undefined>) => {
    configured: boolean
    askConfigured: boolean
    visionConfigured: boolean
    provider: string
    model: string
    visionModel: string
  }
}
