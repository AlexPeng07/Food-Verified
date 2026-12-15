export interface IngredientRoleItemLike {
  name: string
  what: string
  role: string
}

export interface IngredientExplainOutputLike {
  overview: string
  items: IngredientRoleItemLike[]
}

export interface IngredientFactsLike {
  name: string
  category: string
  spec: string
  basisType: '100g' | '100ml' | 'serving'
  servingSize: number | null
  servingUnit: 'g' | 'ml'
  basisLabel: string
  ingredientsText: string
  nutrition: Record<string, number>
  claims: string[]
  error?: string
}

export function handleIngredient(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export const __test__: {
  validateIngredientBody: (body: unknown) => IngredientFactsLike
  splitIngredients: (text: string) => string[]
  localIngredientExplain: (facts: IngredientFactsLike) => IngredientExplainOutputLike
  buildIngredientMessages: (facts: IngredientFactsLike) => { role: string; content: string }[]
  validateIngredientOutput: (
    raw: unknown,
    fallback: IngredientExplainOutputLike,
    ingredientsText: string,
  ) => IngredientExplainOutputLike
  handleIngredient: typeof handleIngredient
  INGREDIENT_SYSTEM_PROMPT: string
  deepseekStatus: (env?: Record<string, string | undefined>) => {
    configured: boolean
    askConfigured: boolean
    visionConfigured: boolean
    provider: string
    model: string
    visionModel: string
  }
}
