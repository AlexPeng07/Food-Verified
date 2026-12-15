/**
 * /api/ingredient 客户端：成分与作用解读。
 * 先读本机缓存，再请求服务端；任何失败返回 null，由调用方保留本机确定性说明。
 */
import type { ProductData } from './types'
import {
  buildIngredientRolesPayload,
  ingredientRolesCacheKey,
  parseIngredientRolesResult,
  type IngredientRolesResult,
} from './ingredientRoles'
import { readKV, writeKV } from './store'

const CACHE_TTL = 7 * 24 * 3600 * 1000

interface CacheBox {
  at: number
  result: IngredientRolesResult
}

export function readCachedIngredientRoles(product: ProductData): IngredientRolesResult | null {
  const key = ingredientRolesCacheKey(product)
  const box = readKV<CacheBox | null>(key, null)
  if (!box || typeof box !== 'object' || typeof box.at !== 'number') return null
  if (Date.now() - box.at > CACHE_TTL) return null
  if (!box.result || !Array.isArray(box.result.items) || !box.result.items.length) return null
  return { ...box.result, cached: true }
}

function writeCachedIngredientRoles(product: ProductData, result: IngredientRolesResult): void {
  try {
    writeKV(ingredientRolesCacheKey(product), { at: Date.now(), result } satisfies CacheBox)
  } catch {
    /* 存储不可用时忽略 */
  }
}

export async function requestIngredientRoles(
  product: ProductData,
  opts: { refresh?: boolean } = {},
): Promise<IngredientRolesResult | null> {
  if (!opts.refresh) {
    const cached = readCachedIngredientRoles(product)
    if (cached) return cached
  }
  let res: Response
  try {
    res = await fetch('/api/ingredient', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ product: buildIngredientRolesPayload(product), refresh: opts.refresh === true }),
      signal: AbortSignal.timeout(16_000),
    })
  } catch {
    return null
  }
  if (!res.ok) return null
  const type = res.headers.get('content-type') || ''
  if (!type.includes('application/json')) return null
  let json: Record<string, unknown> | null = null
  try {
    json = (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
  if (!json || json.ok !== true) return null
  const source = json.source === 'ai' ? 'ai' : 'local'
  const model = typeof json.model === 'string' ? json.model : undefined
  const parsed = parseIngredientRolesResult(json.result, source, model, json.cached === true)
  if (!parsed || source === 'local') return null
  writeCachedIngredientRoles(product, parsed)
  return parsed
}
