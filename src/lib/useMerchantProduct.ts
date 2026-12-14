import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getBusiness, listProducts, type MerchantBusiness, type MerchantProduct } from './models'
import { runSelfCheck, type SelfCheck } from './selfcheck'

export function useMerchantProduct(): {
  products: MerchantProduct[]
  id: string
  setId: (id: string) => void
  product: MerchantProduct | undefined
  business: MerchantBusiness | null
  check: SelfCheck | null
  refresh: () => void
} {
  const [, setTick] = useState(0)
  const [params] = useSearchParams()
  const products = listProducts()
  const [id, setId] = useState(() => {
    const fromQuery = params.get('id')
    if (fromQuery && products.some((p) => p.id === fromQuery)) return fromQuery
    return products[0]?.id ?? ''
  })
  const product = products.find((p) => p.id === id)
  const business = getBusiness()
  const check = product ? runSelfCheck(product, business) : null
  return { products, id, setId, product, business, check, refresh: () => setTick((t) => t + 1) }
}
