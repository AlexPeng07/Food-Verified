/**
 * 本地食物数据检索（服务端，纯 JS + 本地种子 JSON，无第三方依赖）：
 * 合并中国食物成分表（精选 + 全量）、GI 分级与嘌呤库，按同义名、括号别名与基础名匹配食物，
 * 生成带来源与站内入口的简短摘要，供 /api/chat 数据问答作为可引用资料 [S#]。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SEED_DIR = path.join(ROOT, 'data', 'seed')

const SYNONYM_GROUPS = [
  ['番茄', '西红柿', '洋柿子'],
  ['马铃薯', '土豆', '洋芋'],
  ['红薯', '甘薯', '地瓜', '山芋', '番薯'],
  ['酸奶', '酸牛奶', '发酵乳', '酸乳'],
  ['牛奶', '牛乳', '纯牛奶'],
  ['黄豆', '大豆'],
  ['菜花', '花椰菜', '花菜'],
  ['西兰花', '青花菜', '绿花菜'],
  ['菠萝', '凤梨'],
  ['猕猴桃', '奇异果'],
  ['樱桃', '车厘子'],
  ['花生', '落花生'],
  ['核桃', '胡桃'],
  ['卷心菜', '圆白菜', '包菜', '甘蓝'],
  ['香菜', '芫荽'],
  ['蛤蜊', '花蛤', '花甲'],
  ['鱿鱼', '枪乌贼'],
  ['鸡胸肉', '鸡胸', '鸡胸脯肉', '鸡肉'],
  ['猪里脊', '里脊'],
  ['白糖', '白砂糖', '砂糖'],
  ['方便面', '泡面', '速食面'],
  ['火腿肠', '香肠'],
  ['桂圆', '龙眼'],
  ['玉米', '苞米'],
  ['芋头', '芋艿'],
  ['山药', '淮山'],
  ['莲藕', '藕'],
]

const toHalfWidth = (s) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))

function normalizeFoodText(input) {
  return toHalfWidth(String(input ?? '').toLowerCase())
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，,。.、；;：:·\-—–_/\\|'"“”‘’（）()\[\]【】]/g, '')
}

function extractBracketAliases(name) {
  const out = []
  const re = /\[([^\]]+)\]/g
  let m = re.exec(name)
  while (m) {
    for (const part of m[1].split(/[,，、;；]/)) {
      const t = part.trim()
      if (t) out.push(t)
    }
    m = re.exec(name)
  }
  return out
}

function baseFoodName(name) {
  const raw = String(name ?? '')
  const base = raw.replace(/\[[^\]]*\]/g, '').replace(/[（(][^）)]*[）)]/g, '').trim()
  return base || raw.trim()
}

const aliasKey = new Map()
for (const group of SYNONYM_GROUPS) {
  const display = group[0]
  const key = normalizeFoodText(display)
  for (const term of group) aliasKey.set(normalizeFoodText(term), { key, display, terms: group })
}

function canonicalFood(name) {
  const base = baseFoodName(name)
  const hit = aliasKey.get(normalizeFoodText(base))
  if (hit) return { key: hit.key, display: hit.display, synonyms: hit.terms }
  return { key: normalizeFoodText(base), display: base, synonyms: [] }
}

function readSeed(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(SEED_DIR, name), 'utf8'))
  } catch {
    return fallback
  }
}

let cache = null

function load() {
  if (cache) return cache
  const ref = readSeed('food-reference.json', { items: [] }).items || []
  const gi = readSeed('gi-foods.json', { items: [] }).items || []
  const purine = readSeed('purine-foods.json', { items: [] }).items || []
  const compMain = readSeed('food-composition.json', { items: [] }).items || []
  const compMisc = readSeed('food-composition-misc.json', { items: [] }).items || []

  const map = new Map()
  const ensure = (name, extra = []) => {
    const canon = canonicalFood(name)
    let p = map.get(canon.key)
    if (!p) {
      p = { key: canon.key, title: canon.display, aliases: new Set([canon.display, ...canon.synonyms]), ref: [], gi: [], purine: [], full: [] }
      map.set(canon.key, p)
    }
    for (const a of [name, baseFoodName(name), ...extractBracketAliases(name), ...extra]) {
      const t = String(a || '').trim()
      if (t) p.aliases.add(t)
    }
    return p
  }

  for (const it of ref) ensure(it.name, [it.query]).ref.push(it)
  for (const it of gi) ensure(it.name, it.aliases || []).gi.push(it)
  for (const it of purine) ensure(it.name, it.aliases || []).purine.push(it)
  for (const it of compMain) ensure(it.name).full.push(it)
  for (const it of compMisc) ensure(it.name).full.push(it)

  const profiles = []
  for (const p of map.values()) {
    const aliases = [...p.aliases].filter(Boolean)
    const normAliases = [...new Set(aliases.map(normalizeFoodText).filter(Boolean))]
    profiles.push({ ...p, aliases, normAliases })
  }
  cache = { profiles, gi, purine }
  return cache
}

function trimNum(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Math.round(n * 100) / 100
}

function pickComp(p) {
  if (p.ref.length) {
    const sorted = [...p.ref].sort((a, b) => baseFoodName(a.name).length - baseFoodName(b.name).length)
    return { name: sorted[0].name, item: sorted[0] }
  }
  if (!p.full.length) return null
  const titleNorm = normalizeFoodText(p.title)
  const exact = p.full.filter((f) => normalizeFoodText(baseFoodName(f.name)) === titleNorm)
  const pool = exact.length ? exact : p.full
  const sorted = [...pool].sort((a, b) => a.name.length - b.name.length)
  return { name: sorted[0].name, item: sorted[0] }
}

const EXTRA_KEYS = [
  ['维生素C', 'vitaminC', 'mg'],
  ['维C', 'vitaminC', 'mg'],
  ['维生素B1', 'vitaminB1', 'mg'],
  ['维生素B2', 'vitaminB2', 'mg'],
  ['叶酸', 'folate', 'μg'],
  ['维生素E', 'vitaminE', 'mg'],
  ['钙', 'calcium', 'mg'],
  ['铁', 'iron', 'mg'],
  ['钾', 'potassium', 'mg'],
  ['锌', 'zinc', 'mg'],
  ['镁', 'magnesium', 'mg'],
  ['硒', 'selenium', 'μg'],
  ['胆固醇', 'cholesterol', 'mg'],
]

function extraText(item, question) {
  const parts = []
  const seen = new Set()
  for (const [label, key, unit] of EXTRA_KEYS) {
    if (!question.includes(label) || seen.has(key)) continue
    seen.add(key)
    const v = trimNum(item[key])
    if (v !== null) parts.push(`${label} ${v} ${unit}`)
  }
  return parts.join('、')
}

function compositionText(pick, question) {
  if (!pick) return ''
  const it = pick.item
  const parts = []
  const e = trimNum(it.energyKcal)
  if (e !== null) parts.push(`能量 ${e} kcal/100 g`)
  if (question.includes('千焦')) {
    const kj = trimNum(it.energyKJ)
    if (kj !== null) parts.push(`能量 ${kj} kJ/100 g`)
  }
  for (const [key, label, unit] of [
    ['protein', '蛋白质', 'g'],
    ['fat', '脂肪', 'g'],
    ['carb', '碳水', 'g'],
    ['fiber', '膳食纤维', 'g'],
    ['sodium', '钠', 'mg'],
  ]) {
    const v = trimNum(it[key])
    if (v !== null) parts.push(`${label} ${v} ${unit}`)
  }
  const ex = extraText(it, question)
  if (ex) parts.push(ex)
  return parts.length ? `${pick.name}（每 100 g）：${parts.join('，')}` : ''
}

function giText(p, queryNorm) {
  let items = p.gi
  if (!items.length) {
    const data = load()
    const titleNorm = normalizeFoodText(p.title)
    const terms = [titleNorm, ...p.normAliases.filter((n) => n.length >= 2 && n === queryNorm)].filter(Boolean)
    items = data.gi.filter((x) => {
      const n = normalizeFoodText(baseFoodName(x.name))
      if (n.length < 2) return false
      return terms.some((t) => t.length >= 2 && (n === t || n.startsWith(t) || n.endsWith(t) || t.startsWith(n) || t.endsWith(n)))
    })
  }
  if (!items.length) return ''
  const seen = new Set()
  const parts = []
  for (const it of items) {
    const label = `${baseFoodName(it.name)} ${it.giLevel}`
    if (seen.has(label)) continue
    seen.add(label)
    parts.push(label)
    if (parts.length >= 3) break
  }
  return `GI 分级：${parts.join('、')}`
}

function purineText(p, queryNorm) {
  let items = p.purine
  if (!items.length) {
    const data = load()
    const titleNorm = normalizeFoodText(p.title)
    const terms = [titleNorm, ...p.normAliases.filter((n) => n.length >= 2 && n === queryNorm)].filter(Boolean)
    items = data.purine.filter((x) => {
      const n = normalizeFoodText(baseFoodName(x.name))
      if (n.length < 2) return false
      return terms.some((t) => t.length >= 2 && (n === t || n.startsWith(t) || n.endsWith(t) || t.startsWith(n) || t.endsWith(n)))
    })
  }
  if (!items.length) return ''
  const seen = new Set()
  const parts = []
  for (const it of items) {
    const mg = trimNum(it.mgPer100g)
    const label = `${baseFoodName(it.name)} ${mg === null ? '' : `${mg} mg/100 g`}（${it.level}）`
    if (seen.has(label)) continue
    seen.add(label)
    parts.push(label)
    if (parts.length >= 2) break
  }
  return `嘌呤：${parts.join('、')}`
}

/** 按用户提问匹配食物，返回最多 limit 条带成分 / GI / 嘌呤摘要的食物资料 */
export function searchFoodData(query, limit = 3) {
  const data = load()
  const raw = normalizeFoodText(query)
  if (!raw) return []
  const scored = []
  for (const p of data.profiles) {
    let score = 0
    for (const n of p.normAliases) {
      if (!n) continue
      if (n === raw) score = Math.max(score, 100)
      else if (n.length >= 2 && raw.includes(n)) score = Math.max(score, 60 + Math.min(30, n.length * 5))
      else if (raw.length >= 2 && n.includes(raw)) score = Math.max(score, 46 + Math.min(20, raw.length * 4))
    }
    if (score > 0) scored.push({ p, score })
  }
  if (!scored.length) return []
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.p.title.length - b.p.title.length ||
      a.p.title.localeCompare(b.p.title, 'zh-Hans-CN'),
  )
  const explicit = scored.filter((x) => x.score >= 60)
  const pool = explicit.length ? explicit : scored
  const multi = /和|与|跟|以及|、|还是|对比|比较|哪个|谁/.test(query)
  const maxOut = multi ? limit : 1
  const picked = []
  const seen = new Set()
  for (const x of pool) {
    const p = x.p
    if (seen.has(p.key)) continue
    seen.add(p.key)
    const comp = pickComp(p)
    const gi = giText(p, raw)
    const pu = purineText(p, raw)
    const parts = [compositionText(comp, query), gi, pu].filter(Boolean)
    if (!parts.length) continue
    const title = (p.ref[0] && p.ref[0].query) || baseFoodName(p.title) || p.title
    picked.push({
      key: p.key,
      title,
      displayName: (comp && comp.name) || (p.gi[0] && p.gi[0].name) || (p.purine[0] && p.purine[0].name) || p.title,
      snippet: parts.join('；'),
      to: `/foods?q=${encodeURIComponent(title)}`,
    })
    if (picked.length >= maxOut) break
  }
  return picked
}

/** 转为 /api/chat 可引用的来源列表（kind: 'food'） */
export function foodSources(query, limit = 3) {
  return searchFoodData(query, limit).map((f, i) => ({
    id: `food-${i + 1}`,
    kind: 'food',
    title: `食物数据：${f.title}`,
    snippet: f.snippet,
    ref: '中国食物成分表 / GI 分级（糖尿病食养指南 2023） / 嘌呤库',
    to: f.to,
  }))
}

export const __test__ = {
  searchFoodData,
  foodSources,
  normalizeFoodText,
  baseFoodName,
  load,
  SEED_DIR,
}
