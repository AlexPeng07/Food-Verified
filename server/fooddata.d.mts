export interface FoodDataResult {
  key: string
  title: string
  displayName: string
  snippet: string
  to: string
}

export const __test__: {
  searchFoodData: (query: string, limit?: number) => FoodDataResult[]
  foodSources: (query: string, limit?: number) => { id: string; kind: string; title: string; snippet: string; ref: string; to?: string }[]
  normalizeFoodText: (input: string) => string
  baseFoodName: (name: string) => string
  load: () => unknown
  SEED_DIR: string
}
