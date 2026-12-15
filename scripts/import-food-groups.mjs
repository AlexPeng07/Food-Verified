/**
 * 一次性导入脚本：把 食品分组.zip（30 组真实商品图 + 标签图 + JSON 转录）转成平台种子档案。
 * - 输入：项目根 食品分组.zip
 * - 输出：public/archive/gNN-food.jpg、gNN-label.jpg；data/seed/archive-products.json
 * 注意：sharp 仅此脚本使用；产物提交进仓库，原始 zip 不入库。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import sharp from 'sharp'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ZIP_PATH = path.join(ROOT, '食品分组.zip')
const OUT_IMG_DIR = path.join(ROOT, 'public', 'archive')
const OUT_JSON = path.join(ROOT, 'data', 'seed', 'archive-products.json')
const CLAIMS_PATH = path.join(ROOT, 'data', 'seed', 'claims.json')

/** 显式品类映射（必须是 food-categories.json 中已有的 name） */
export const GROUP_CATEGORIES = {
  1: '方便食品', 2: '碳酸饮料', 3: '树坚果', 4: '方便食品', 5: '鸡蛋',
  6: '休闲食品', 7: '糖果', 8: '碳酸饮料', 9: '液态乳', 10: '树坚果',
  11: '休闲食品', 12: '休闲食品', 13: '休闲食品', 14: '休闲食品', 15: '休闲食品',
  16: '方便食品', 17: '休闲食品', 18: '方便食品', 19: '小吃、甜饼', 20: '小吃、甜饼',
  21: '小吃、甜饼', 22: '奶酪', 23: '小吃、甜饼', 24: '休闲食品', 25: '含乳饮料',
  26: '糖果', 27: '休闲食品', 28: '小吃、甜饼', 29: '蛋糕、甜点', 30: '休闲食品',
}

const NUM_RE = /(\d+(?:\.\d+)?)/

function numOf(s) {
  const m = String(s ?? '').replace(/\s+/g, '').match(NUM_RE)
  return m ? Number(m[1]) : null
}

/** 解析 基准 字符串 → Basis */
export function parseBasis(raw) {
  const s = String(raw ?? '')
    .replace(/\s+/g, '')
    .replace(/[()（）]/g, '')
  if (/每\s*100\s*毫升|每\s*100\s*ml/i.test(s)) return { type: '100ml' }
  if (/每\s*100\s*克|每\s*100\s*g/i.test(s)) return { type: '100g' }
  let m = s.match(/每份.*?(\d+(?:\.\d+)?)(?:克|g|毫升|ml)/i)
  if (m) {
    const unit = /毫升|ml/i.test(m[0]) ? 'ml' : 'g'
    return { type: 'serving', servingSize: Number(m[1]), servingUnit: unit }
  }
  m = s.match(/^每\s*(\d+(?:\.\d+)?)(克|g|毫升|ml)/i)
  if (m && Number(m[1]) !== 100) {
    const unit = /毫升|ml/i.test(m[2]) ? 'ml' : 'g'
    return { type: 'serving', servingSize: Number(m[1]), servingUnit: unit }
  }
  return { type: '100g' }
}

/** 能量：优先千卡，其次千焦 ÷ 4.184，保留 1 位小数 */
export function parseEnergyKcal(raw) {
  const t = String(raw ?? '').replace(/\s+/g, '').toLowerCase()
  const kcal = t.match(/([\d.]+)(千卡|大卡|kcal)/)
  if (kcal) return Number(kcal[1])
  const kj = t.match(/([\d.]+)(千焦|kj)/)
  if (kj) return Math.round((Number(kj[1]) / 4.184) * 10) / 10
  const n = numOf(t)
  return n === null ? null : Math.round((n / 4.184) * 10) / 10
}

/** 克：支持 g/克，若为 mg/毫克 则除以 1000 */
export function parseGrams(raw) {
  const t = String(raw ?? '').replace(/\s+/g, '').toLowerCase()
  const n = numOf(t)
  if (n === null) return null
  if (/毫克|mg/.test(t)) return Math.round((n / 1000) * 1000) / 1000
  return n
}

/** 毫克：支持 mg/毫克；若为 g/克 则乘以 1000 */
export function parseMilligrams(raw) {
  const t = String(raw ?? '').replace(/\s+/g, '').toLowerCase()
  const n = numOf(t)
  if (n === null) return null
  if (/克|g/.test(t) && !/毫克|mg/.test(t)) return Math.round(n * 1000 * 1000) / 1000
  return n
}

function cleanItemName(raw) {
  return String(raw ?? '').replace(/^[\s\-－—–]+/, '').trim()
}

/** 把一张营养表的项目数组解析为平台 Nutrition；缺失不写键 */
export function parseNutritionItems(items) {
  const out = {}
  for (const item of items || []) {
    const name = cleanItemName(item?.['项目'])
    const val = String(item?.['含量'] ?? '')
    if (!name) continue
    let n = null
    if (name === '能量') {
      n = parseEnergyKcal(val)
      if (n !== null) out.energyKcal = n
    } else if (name === '蛋白质') {
      n = parseGrams(val)
      if (n !== null) out.protein = n
    } else if (name === '脂肪') {
      n = parseGrams(val)
      if (n !== null) out.fat = n
    } else if (name === '饱和脂肪' || name === '饱和脂肪酸') {
      n = parseGrams(val)
      if (n !== null) out.saturatedFat = n
    } else if (name === '反式脂肪' || name === '反式脂肪酸') {
      n = parseGrams(val)
      if (n !== null) out.transFat = n
    } else if (name === '碳水化合物') {
      n = parseGrams(val)
      if (n !== null) out.carb = n
    } else if (name === '糖' || name.startsWith('糖（') || name.startsWith('糖(')) {
      n = parseGrams(val)
      if (n !== null) out.sugar = n
    } else if (name === '膳食纤维') {
      n = parseGrams(val)
      if (n !== null) out.fiber = n
    } else if (name === '钠') {
      n = parseMilligrams(val)
      if (n !== null) out.sodium = n
    } else if (name === '胆固醇') {
      n = parseMilligrams(val)
      if (n !== null) out.cholesterol = n
    }
  }
  return out
}

function normClaim(s) {
  return String(s ?? '')
    .replace(/[\s\u3000]/g, '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Oo〇]/g, '0')
    .replace(/％/g, '%')
    .toLowerCase()
}

const ADDED_RE = /(不添加|0添加|零添加|未添加|无添加|不使用|0使用)/
const SUPPLEMENT_ALIASES = { 'sucrose.free': ['不含蔗糖'], 'sugar.free': ['没有糖'], 'sodium.free': ['不含盐'], 'fat.free': ['没有脂肪'] }

/** 仅从 产品名 + 其他标签信息 中按 claims.json 别名匹配声称；不猜图片 */
export function matchClaims(name, labelNotes, ruleList) {
  const rawBlob = `${name || ''}\n${labelNotes || ''}`
  const blob = normClaim(rawBlob)
  if (!blob) return []
  const hits = []
  for (const rule of ruleList) {
    if (rule.id === 'no_added') {
      const m = blob.match(ADDED_RE)
      if (m) hits.push({ id: 'no_added', text: m[0] })
      continue
    }
    const aliases = [...rule.aliases, ...(SUPPLEMENT_ALIASES[rule.id] || [])].sort((a, b) => b.length - a.length)
    for (const alias of aliases) {
      const a = normClaim(alias)
      if (a && blob.includes(a)) {
        let text = alias
        // 标签常见写法「0反式脂肪酸」，保留原文完整写法
        if (rule.id === 'transfat.free' && alias.endsWith('脂肪') && rawBlob.includes(`${alias}酸`)) text = `${alias}酸`
        hits.push({ id: rule.id, text })
        break
      }
    }
  }
  return hits
}

/** 仅从明确「含有」/「致敏」语句里提取八类致敏物质；排除「可能含有/共线」等提示 */
export function extractAllergens(labelNotes) {
  const text = String(labelNotes ?? '')
  const segs = text.split(/[;；\n。]/)
  const out = new Set()
  const map = [
    ['gluten', /小麦|麸质|含麸质|面筋/],
    ['crustacean', /甲壳|虾|蟹|龙虾/],
    ['fish', /鱼|鱼类/],
    ['egg', /鸡蛋|蛋类|蛋制品|蛋/],
    ['peanut', /花生/],
    ['soy', /大豆|黄豆|豆制品/],
    ['milk', /乳制品|牛奶|乳粉|乳清|乳糖|奶/],
    ['nut', /坚果|核桃|腰果|榛子|杏仁|开心果|碧根果|夏威夷果/],
  ]
  for (const seg of segs) {
    if (!/致敏|含有/.test(seg)) continue
    if (/可能含有|也可能|共线|同一生产设备|也加工|也生产/.test(seg)) continue
    // 「可能含…」属于交叉污染提示，不算明确含有；只取前半段
    const declared = seg.split(/可能含|如可能含|也可能含/)[0]
    if (!/致敏|含有/.test(declared)) continue
    for (const [id, re] of map) if (re.test(declared)) out.add(id)
  }
  return [...out]
}

function cleanSpec(raw) {
  return String(raw ?? '').replace(/^\s*净含量\s*[:：]\s*/, '').replace(/\s+/g, ' ').trim()
}

function buildNote(tables, dataNote) {
  const parts = []
  if (!tables.length) parts.push('标签图中未见完整营养成分表；未标示的营养项目不做补充，不按 0 计。')
  else if (tables.length > 1) parts.push(`营养表按原图拆分为 ${tables.length} 张，主表：${tables[0]['表名'] || '表 1'}；其余表见「标签原始营养表」。`)
  if (dataNote) parts.push(dataNote)
  parts.push('按社区用户上传的商品图与标签图转录，结论依据标签标示值与公开标准文本。')
  return parts.join(' ')
}

/** 组装单条种子档案（纯函数，方便单测） */
export function buildArchiveSeed(group, rawJson, claimsRules) {
  const tables = Array.isArray(rawJson['营养成分表']) ? rawJson['营养成分表'] : []
  const primary = tables[0]
  const spec = cleanSpec(rawJson['净含量'])
  let basis = primary ? parseBasis(primary['基准']) : /毫升|ml/i.test(spec) ? { type: '100ml' } : { type: '100g' }
  const nutrition = primary ? parseNutritionItems(primary['项目']) : {}
  const labelNotes = String(rawJson['其他标签信息'] ?? '').trim()
  const name = String(rawJson['产品名'] ?? '').trim()
  const nn = String(group).padStart(2, '0')
  return {
    id: `arch-${nn}`,
    no: `A-${nn}`,
    name,
    brand: String(rawJson['品牌'] ?? '').trim(),
    spec,
    category: GROUP_CATEGORIES[group] || '其他',
    basis,
    nutrition,
    ingredientsText: String(rawJson['配料表'] ?? '').replace(/\r\n?/g, '\n').replace(/\n+/g, '；').replace(/[ \t]+/g, ' ').trim(),
    claims: matchClaims(name, labelNotes, claimsRules),
    allergens: extractAllergens(labelNotes),
    images: { front: `g${nn}-food.jpg`, back: `g${nn}-label.jpg` },
    source: 'provided',
    synthetic: false,
    reviewed: false,
    note: buildNote(tables, String(rawJson['数据说明'] ?? '').trim()),
    labelNotes,
    nutritionTables: tables,
  }
}

async function processImage(buf, outFile, maxEdge, quality) {
  await sharp(buf)
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toFile(outFile)
}

async function main() {
  if (!fs.existsSync(ZIP_PATH)) {
    console.error(`找不到 ${ZIP_PATH}，请先把 食品分组.zip 放到项目根目录`)
    process.exit(1)
  }
  const claimsRules = JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8')).claims
  const zip = unzipSync(new Uint8Array(fs.readFileSync(ZIP_PATH)))
  const entries = Object.keys(zip)
  fs.mkdirSync(OUT_IMG_DIR, { recursive: true })

  // 按文件夹归组
  const groups = new Map()
  for (const name of entries) {
    const m = name.match(/^食品分组\/(\d+)-[^/]+\//)
    if (!m) continue
    const g = Number(m[1])
    if (!groups.has(g)) groups.set(g, {})
    groups.get(g)[name] = zip[name]
  }

  const products = []
  let totalOutBytes = 0
  for (const g of [...groups.keys()].sort((a, b) => a - b)) {
    const files = groups.get(g)
    const jsonName = Object.keys(files).find((n) => n.endsWith('.json'))
    if (!jsonName) {
      console.error(`组 ${g} 找不到 JSON，跳过`)
      continue
    }
    const raw = JSON.parse(strFromU8(files[jsonName]))
    const product = buildArchiveSeed(g, raw, claimsRules)
    const nn = String(g).padStart(2, '0')
    const foodEntry = Object.keys(files).find((n) => n.endsWith('/食品图.jpg'))
    const labelEntry = Object.keys(files).find((n) => n.endsWith('/配料表与营养成分表.jpg'))
    if (foodEntry) {
      const outFile = path.join(OUT_IMG_DIR, `g${nn}-food.jpg`)
      await processImage(Buffer.from(files[foodEntry]), outFile, 1200, 80)
      totalOutBytes += fs.statSync(outFile).size
    } else {
      console.warn(`组 ${g} 缺食品图`)
    }
    if (labelEntry) {
      const outFile = path.join(OUT_IMG_DIR, `g${nn}-label.jpg`)
      await processImage(Buffer.from(files[labelEntry]), outFile, 2000, 78)
      totalOutBytes += fs.statSync(outFile).size
    } else {
      console.warn(`组 ${g} 缺标签图`)
    }
    products.push(product)
  }

  const out = {
    updatedAt: '2026-12-14',
    source: '社区用户上传的（食品分组.zip）',
    sourceNote: '商品图与标签图由社区用户上传的；平台按图转录配料与营养表；图片与商标归原权利人所有',
    count: products.length,
    products,
  }
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(out, null, 1)}\n`, 'utf8')
  const claimCount = products.reduce((n, p) => n + p.claims.length, 0)
  console.log(`导入完成：${products.length} 组商品；图片总大小 ${(totalOutBytes / 1024 / 1024).toFixed(2)} MB；自动匹配声称 ${claimCount} 条`)
  for (const p of products.filter((x) => x.claims.length)) {
    console.log(`  ${p.id} ${p.name} → ${p.claims.map((c) => `${c.id}:${c.text}`).join('、')}`)
  }
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
