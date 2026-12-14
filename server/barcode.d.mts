export function handleBarcode(
  req: unknown,
  res: unknown,
  env?: Record<string, string | undefined>,
): Promise<void>

export const __test__: {
  normalizeBarcode: (input: unknown) => string | null
  matchLocalProduct: (products: unknown[], code: string) => Record<string, unknown> | null
  mapOffNutriments: (nutriments: unknown) => Record<string, number>
  mapOffProduct: (
    raw: unknown,
    code: string,
  ) => {
    product: {
      id: string
      name: string
      brand?: string
      spec?: string
      basis: { type: string }
      nutrition: Record<string, number>
      ingredientsText: string
      claims: unknown[]
      source: string
      synthetic: boolean
      reviewed: boolean
      barcode: string
      note: string
    }
    image?: string
  }
  OFF_NOTE: string
  handleBarcode: typeof handleBarcode
}
