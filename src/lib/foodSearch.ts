/**
 * 食物统一检索 —— 把中国食物成分表（精选）、GI 分级、嘌呤含量三份数据按同一种食物合并成一张卡片。
 * 支持常见同义名（番茄/西红柿、土豆/马铃薯、酸奶/酸乳…）、括号别名与子串匹配；
 * 不改变任何原始数值，只负责更快找到食物与对应的参考数据。
 */
import { foodReference, giFoods, purineFoods } from './seed'

export type FoodReferenceItem = (typeof foodReference)[number]
export type GiFoodItem = (typeof giFoods)[number]
export type PurineFoodItem = (typeof purineFoods)[number]

export interface FoodProfile {
  key: string
  title: string
  aliases: string[]
  comp: FoodReferenceItem[]
  gi: GiFoodItem[]
  purine: PurineFoodItem[]
}

export interface FoodSearchHit extends FoodProfile {
  score: number
}

export const SYNONYM_GROUPS: string[][] = [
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
  ['鸡胸肉', '鸡胸'],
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

export const SUGGESTED_FOOD_QUERIES = ['米饭', '鸡蛋', '豆腐', '牛奶', '番茄', '土豆', '虾', '燕麦', '苹果', '香蕉', '鸡胸肉', '酸奶']

const toHalfWidth = (s: string) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))

export function normalizeFoodText(input: string): string {
  return toHalfWidth(String(input ?? '').toLowerCase())
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，,。.、；;：:·\-—–_/\\|'"“”‘’]/g, '')
}

/** 名称里的方括号别名（如 番茄[西红柿]、马铃薯[土豆，洋芋]） */
export function extractBracketAliases(name: string): string[] {
  const out: string[] = []
  const re = /\[([^\]]+)\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(name)) !== null) {
    for (const part of m[1].split(/[,，、;；]/)) {
      const t = part.trim()
      if (t) out.push(t)
    }
  }
  return out
}

/** 去掉括号说明后的基础名（如 鸡蛋(熟) → 鸡蛋、番茄[西红柿] → 番茄） */
export function baseFoodName(name: string): string {
  const base = String(name ?? '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .trim()
  return base || String(name ?? '').trim()
}

const canonicalByAlias = new Map<string, { key: string; display: string; terms: string[] }>()
for (const group of SYNONYM_GROUPS) {
  const display = group[0]
  const key = normalizeFoodText(display)
  for (const term of group) {
    canonicalByAlias.set(normalizeFoodText(term), { key, display, terms: group })
  }
}

export function canonicalFood(name: string): { key: string; display: string; synonyms: string[] } {
  const base = baseFoodName(name)
  const hit = canonicalByAlias.get(normalizeFoodText(base))
  if (hit) return { key: hit.key, display: hit.display, synonyms: hit.terms }
  return { key: normalizeFoodText(base), display: base, synonyms: [] }
}

interface RawProfile extends FoodProfile {
  aliasSet: Set<string>
  normSet: Set<string>
}

let cache: RawProfile[] | null = null

function buildProfiles(): RawProfile[] {
  const map = new Map<string, RawProfile>()
  const ensure = (name: string, extraAliases: string[] = []): RawProfile => {
    const canon = canonicalFood(name)
    let p = map.get(canon.key)
    if (!p) {
      p = {
        key: canon.key,
        title: canon.display,
        aliases: [],
        comp: [],
        gi: [],
        purine: [],
        aliasSet: new Set<string>(),
        normSet: new Set<string>(),
      }
      map.set(canon.key, p)
      p.aliasSet.add(canon.display)
      for (const t of canon.synonyms) p.aliasSet.add(t)
    }
    const base = baseFoodName(name)
    p.aliasSet.add(base)
    for (const a of extractBracketAliases(name)) p.aliasSet.add(a)
    for (const a of extraAliases) if (a.trim()) p.aliasSet.add(a.trim())
    p.normSet.add(normalizeFoodText(name))
    p.normSet.add(normalizeFoodText(base))
    for (const a of p.aliasSet) p.normSet.add(normalizeFoodText(a))
    return p
  }

  for (const it of foodReference) {
    const p = ensure(it.name, [it.query])
    p.comp.push(it)
  }
  for (const it of giFoods) {
    const p = ensure(it.name, it.aliases ?? [])
    p.gi.push(it)
  }
  for (const it of purineFoods) {
    const p = ensure(it.name, it.aliases ?? [])
    p.purine.push(it)
  }

  const out = [...map.values()]
  for (const p of out) {
    p.aliases = [...p.aliasSet].filter((a) => a !== p.title && normalizeFoodText(a) !== normalizeFoodText(p.title))
  }
  return out
}

export function foodProfiles(): FoodProfile[] {
  if (!cache) cache = buildProfiles()
  return cache.map((p) => ({ key: p.key, title: p.title, aliases: p.aliases, comp: p.comp, gi: p.gi, purine: p.purine }))
}

function scoreProfile(p: RawProfile, raw: string, index: number): number {
  if (!raw) return 0
  if (p.key === raw) return 100
  const norms = p.normSet
  if (norms.has(raw)) return 96
  for (const group of SYNONYM_GROUPS) {
    if (group.some((t) => normalizeFoodText(t) === raw) && normalizeFoodText(group[0]) === p.key) return 98
  }
  let score = 0
  for (const n of norms) {
    if (!n) continue
    if (n.startsWith(raw)) score = Math.max(score, index === 0 ? 88 : 84)
    else if (raw.startsWith(n) && n.length >= 2) score = Math.max(score, 80)
    else if (raw.length >= 2 && n.includes(raw)) score = Math.max(score, 66)
    else if (n.length >= 2 && raw.includes(n)) score = Math.max(score, 74)
  }
  // 同义词部分匹配：如查询「番茄炒蛋」命中「番茄」
  if (!score) {
    for (const group of SYNONYM_GROUPS) {
      if (normalizeFoodText(group[0]) !== p.key) continue
      if (group.some((t) => {
        const n = normalizeFoodText(t)
        return n.length >= 2 && raw.includes(n)
      })) score = 72
    }
  }
  return score
}

/** 统一速查：一次查询合并展示成分、GI 分级与嘌呤 */
export function unifiedFoodSearch(query: string, limit = 24): FoodSearchHit[] {
  if (!cache) cache = buildProfiles()
  const raw = normalizeFoodText(query)
  if (!raw) return []
  const profiles = cache
  const hits: FoodSearchHit[] = []
  profiles.forEach((p, i) => {
    const score = scoreProfile(p, raw, i)
    if (score > 0) hits.push({ ...stripRaw(p), score })
  })
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'zh-Hans-CN')).slice(0, limit)
}

function stripRaw(p: RawProfile): FoodProfile {
  return { key: p.key, title: p.title, aliases: p.aliases, comp: p.comp, gi: p.gi, purine: p.purine }
}

/** 单条食物名称匹配（用于 GI / 嘌呤标签页搜索）：支持别名与同义名 */
export function matchFoodEntry(name: string, aliases: string[] | undefined, query: string): boolean {
  const raw = normalizeFoodText(query)
  if (!raw) return true
  const names = [name, ...(aliases ?? [])].flatMap((x) => [normalizeFoodText(x), normalizeFoodText(baseFoodName(x))])
  if (names.some((n) => n && (n === raw || n.startsWith(raw) || (raw.length >= 2 && n.includes(raw)) || (n.length >= 2 && raw.includes(n))))) {
    return true
  }
  for (const group of SYNONYM_GROUPS) {
    if (group.some((t) => normalizeFoodText(t) === raw)) {
      if (group.some((t) => names.some((n) => n.includes(normalizeFoodText(t))))) return true
    }
  }
  return false
}

/** 全量成分表（3477 条）的单条匹配：支持括号别名与同义名 */
export function matchCompositionName(name: string, query: string): boolean {
  const raw = normalizeFoodText(query)
  if (!raw) return true
  const names = [normalizeFoodText(name), normalizeFoodText(baseFoodName(name)), ...extractBracketAliases(name).map(normalizeFoodText)]
  if (names.some((n) => n === raw || n.startsWith(raw) || (raw.length >= 2 && n.includes(raw)))) return true
  for (const group of SYNONYM_GROUPS) {
    if (group.some((t) => normalizeFoodText(t) === raw)) {
      if (group.some((t) => names.some((n) => n.includes(normalizeFoodText(t))))) return true
    }
  }
  return false
}
