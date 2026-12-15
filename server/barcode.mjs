/**
 * /api/barcode —— 条码查询（本地社区用户上传的档案优先，再查 Open Food Facts 单条）
 * 遵守边界：只回答“这是谁”，不做判定；不批量抓取、不写文件、不需要 DeepSeek key；
 * OFF 数据由志愿者贡献，可能缺失或过时（ODbL 许可，页面需署名），字段缺失不补 0。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ensureSystemTrust } from './deepseek.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ARCHIVE_FILE = path.join(ROOT, 'data', 'seed', 'archive-products.json')
const OFF_BASE = 'https://world.openfoodfacts.org/api/v2/product/'
const OFF_FIELDS =
  'code,product_name,product_name_zh,brands,quantity,ingredients_text_zh,ingredients_text,nutriments,image_front_url,image_ingredients_url,image_nutrition_url'
const OFF_USER_AGENT = 'Food-Verified/0.1 (competition demo)'
const CODE_RE = /^\d{8,14}$/
const RATE_LIMIT_PER_MIN = Number(process.env.BARCODE_RATE_PER_MIN) || 10
const RATE = new Map()
const OFF_NOTE = '来自 Open Food Facts，ODbL 许可；字段由志愿者贡献，可能缺失或过时，以包装实物为准'

let archiveCache = null

function loadArchiveProducts() {
  if (archiveCache) return archiveCache
  try {
    const json = JSON.parse(fs.readFileSync(ARCHIVE_FILE, 'utf8'))
    archiveCache = Array.isArray(json.products) ? json.products : []
  } catch {
    archiveCache = []
  }
  return archiveCache
}

export function normalizeBarcode(input) {
  const code = String(input ?? '').trim()
  return CODE_RE.test(code) ? code : null
}

/** 本地社区用户上传的档案里匹配 barcode 字段（当前 30 组无可用条码，字段存在时才命中） */
export function matchLocalProduct(products, code) {
  if (!Array.isArray(products)) return null
  const hit = products.find((p) => p && typeof p.barcode === 'string' && p.barcode.trim() === code)
  return hit ? { ...hit, source: 'provided', synthetic: false, reviewed: false } : null
}

function num(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

const round2 = (n) => Math.round(n * 100) / 100

/**
 * OFF nutriments → 引擎字段（100g 基准；单位与引擎一致）。
 * OFF 的 *_100g 数值以 g 计：钠、胆固醇按 g×1000 转 mg；缺失字段不写入（不补 0）。
 */
export function mapOffNutriments(nutriments) {
  const src = nutriments && typeof nutriments === 'object' ? nutriments : {}
  const out = {}
  const direct = [
    ['energy-kcal_100g', 'energyKcal'],
    ['proteins_100g', 'protein'],
    ['fat_100g', 'fat'],
    ['saturated-fat_100g', 'saturatedFat'],
    ['trans-fat_100g', 'transFat'],
    ['carbohydrates_100g', 'carb'],
    ['sugars_100g', 'sugar'],
    ['fiber_100g', 'fiber'],
  ]
  for (const [from, to] of direct) {
    const n = num(src[from])
    if (n !== null) out[to] = n
  }
  const sodium = num(src['sodium_100g'])
  if (sodium !== null) out.sodium = round2(sodium * 1000)
  const cholesterol = num(src['cholesterol_100g'])
  if (cholesterol !== null) out.cholesterol = round2(cholesterol * 1000)
  return out
}

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** OFF 单条产品对象 → ProductData（只映射身份与标签字段，不做判定、不生成声称） */
export function mapOffProduct(raw, code) {
  const p = raw && typeof raw === 'object' ? raw : {}
  const name = text(p.product_name_zh) || text(p.product_name) || `条码 ${code}`
  const brand = text(p.brands)
  const spec = text(p.quantity)
  const ingredients = text(p.ingredients_text_zh) || text(p.ingredients_text)
  const product = {
    id: `off-${code}`,
    name,
    ...(brand ? { brand } : {}),
    ...(spec ? { spec } : {}),
    basis: { type: '100g' },
    nutrition: mapOffNutriments(p.nutriments),
    ingredientsText: ingredients,
    claims: [],
    source: 'off',
    synthetic: false,
    reviewed: false,
    barcode: code,
    note: OFF_NOTE,
  }
  const image = text(p.image_front_url)
  return { product, image: image || undefined }
}

function sendJson(res, status, body) {
  if (!res || res.writableEnded) return
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

function rateLimited(req) {
  if (!Number.isFinite(RATE_LIMIT_PER_MIN) || RATE_LIMIT_PER_MIN <= 0) return false
  const key = String(req.headers?.['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'local').trim()
  const now = Date.now()
  const bucket = RATE.get(key)
  if (!bucket || now - bucket.start > 60_000) {
    RATE.set(key, { start: now, count: 1 })
    if (RATE.size > 300) {
      for (const [k, v] of RATE) if (now - v.start > 60_000) RATE.delete(k)
    }
    return false
  }
  bucket.count += 1
  return bucket.count > RATE_LIMIT_PER_MIN
}

export async function handleBarcode(req, res, env = process.env) {
  const method = String(req.method || 'GET').toUpperCase()
  if (method === 'HEAD') {
    sendJson(res, 200, { ok: true })
    return
  }
  if (method !== 'GET') {
    req.resume?.()
    sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
    return
  }

  let url
  try {
    url = new URL(req.url || '/', 'http://localhost')
  } catch {
    sendJson(res, 400, { ok: false, error: 'bad_code' })
    return
  }
  const code = normalizeBarcode(url.searchParams.get('code'))
  if (!code) {
    sendJson(res, 400, { ok: false, error: 'bad_code' })
    return
  }
  if (rateLimited(req)) {
    sendJson(res, 429, { ok: false, error: 'rate_limited' })
    return
  }

  const local = matchLocalProduct(loadArchiveProducts(), code)
  if (local) {
    sendJson(res, 200, { ok: true, found: true, via: 'local', product: local })
    return
  }

  let upstream
  try {
    ensureSystemTrust()
    upstream = await fetch(`${OFF_BASE}${code}.json?fields=${OFF_FIELDS}`, {
      method: 'GET',
      headers: { 'User-Agent': OFF_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(6_000),
    })
  } catch (e) {
    const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
    console.error('[barcode] OFF request failed:', name, e instanceof Error ? e.message : String(e))
    sendJson(res, 502, { ok: false, error: 'upstream' })
    return
  }

  if (upstream.status === 404) {
    sendJson(res, 200, { ok: true, found: false })
    return
  }
  if (!upstream.ok) {
    sendJson(res, 502, { ok: false, error: 'upstream' })
    return
  }

  let data
  try {
    data = await upstream.json()
  } catch {
    sendJson(res, 502, { ok: false, error: 'upstream' })
    return
  }
  if (!data || typeof data !== 'object' || data.status === 0 || !data.product || typeof data.product !== 'object') {
    sendJson(res, 200, { ok: true, found: false })
    return
  }
  const mapped = mapOffProduct(data.product, code)
  sendJson(res, 200, { ok: true, found: true, via: 'off', product: mapped.product, ...(mapped.image ? { image: mapped.image } : {}) })
}

export const __test__ = {
  normalizeBarcode,
  matchLocalProduct,
  mapOffNutriments,
  mapOffProduct,
  OFF_NOTE,
  handleBarcode,
}
