export const GROUP_CATEGORIES: Record<number, string>

export interface ParsedBasis {
  type: '100g' | '100ml' | 'serving'
  servingSize?: number
  servingUnit?: 'g' | 'ml'
}

export interface ParsedClaim {
  id: string
  text: string
}

export function parseBasis(raw: unknown): ParsedBasis
export function parseEnergyKcal(raw: unknown): number | null
export function parseGrams(raw: unknown): number | null
export function parseMilligrams(raw: unknown): number | null
export function parseNutritionItems(items: unknown): Record<string, number>
export function matchClaims(name: string, labelNotes: string, ruleList: readonly { id: string; aliases: string[] }[]): ParsedClaim[]
export function extractAllergens(labelNotes: string): string[]
export function buildArchiveSeed(
  group: number,
  rawJson: Record<string, unknown>,
  claimsRules: readonly { id: string; aliases: string[] }[],
): Record<string, unknown>
