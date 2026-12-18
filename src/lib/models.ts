/**
 * 本机数据模型 —— 所有“用户产生”的内容都只保存在这台设备上。
 * 不做账号体系；商品笔记支持一句口语化感受 + 预设关联项，反馈与贡献使用结构化字段。
 */
import { idbDel, idbGet, idbPut, readKV, uid, writeKV } from './store'
import { encodePayload, type EncodeResult } from './payload'
import { evaluateProduct, splitClaimsByRule } from './engine'
import type { Basis, Nutrition, Outcome, ProductClaim, ProductData } from './types'

/* ============ 拍照核验草稿 ============ */

export type ImageSlot = 'front' | 'ingredients' | 'nutrition'

export interface DraftImage {
  slot: ImageSlot
  key: string
  name: string
  width: number
  height: number
  kb: number
  brightness: number
  warnings: string[]
}

export type DraftMode = 'photo' | 'manual' | 'example' | 'archive'

export interface ScanDraft {
  id: string
  mode: DraftMode
  exampleId?: string
  images: DraftImage[]
  name: string
  spec: string
  category: string
  basis: Basis
  nutrition: Nutrition
  ingredientsText: string
  claims: ProductClaim[]
  confirmed: boolean
  updatedAt: string
  /** 识别服务返回的字段置信度（0–1）；人工改过的字段会删除对应键 */
  recognition?: {
    at: string
    confidence: Record<string, number>
  }
}

const DRAFT_KEY = 'draft:scan'

export function newDraft(mode: DraftMode = 'manual'): ScanDraft {
  return {
    id: uid(),
    mode,
    images: [],
    name: '',
    spec: '',
    category: '',
    basis: { type: '100g' },
    nutrition: {},
    ingredientsText: '',
    claims: [],
    confirmed: false,
    updatedAt: new Date().toISOString(),
  }
}

export function getDraft(): ScanDraft | null {
  return readKV<ScanDraft | null>(DRAFT_KEY, null)
}

export function saveDraft(draft: ScanDraft): void {
  writeKV(DRAFT_KEY, { ...draft, updatedAt: new Date().toISOString() })
}

export function clearDraft(): void {
  writeKV(DRAFT_KEY, null)
}

export function draftToProduct(draft: ScanDraft): ProductData {
  return {
    id: draft.id,
    name: draft.name.trim() || '未命名商品',
    spec: draft.spec.trim() || undefined,
    category: draft.category || undefined,
    basis: draft.basis,
    nutrition: draft.nutrition,
    ingredientsText: draft.ingredientsText,
    claims: draft.claims,
    source: draft.mode === 'example' ? 'demo' : draft.mode === 'archive' ? 'provided' : 'photo',
    reviewed: false,
    note: draft.mode === 'example' ? '由示例包装预填的字段，用于示例对照。' : draft.mode === 'archive' ? '由社区上传档案带入的字段，用于核对。' : undefined,
  }
}

export interface CompressedImage {
  dataUrl: string
  width: number
  height: number
  kb: number
  brightness: number
  warnings: string[]
}

/** 浏览器端压缩 + 粗略质量提示（只提示，不阻断） */
export async function compressImage(file: File, options?: { maxSide?: number; quality?: number }): Promise<CompressedImage> {
  const bitmap = await createImageBitmap(file)
  const maxSide = options?.maxSide ?? 1600
  const quality = options?.quality ?? 0.82
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('无法读取图片')
  ctx.drawImage(bitmap, 0, 0, width, height)
  const dataUrl = canvas.toDataURL('image/jpeg', quality)

  // 亮度抽样
  const sample = document.createElement('canvas')
  sample.width = 32
  sample.height = 32
  const sctx = sample.getContext('2d')
  let brightness = 128
  if (sctx) {
    sctx.drawImage(canvas, 0, 0, 32, 32)
    const { data } = sctx.getImageData(0, 0, 32, 32)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    brightness = sum / (data.length / 4)
  }

  const warnings: string[] = []
  if (brightness < 55) warnings.push('这张可能偏暗，建议补光重拍')
  if (brightness > 235) warnings.push('这张可能过曝，建议避开反光')
  if (Math.min(width, height) < 640) warnings.push('这张分辨率偏低，文字可能认不清')

  const kb = Math.round((dataUrl.length * 0.75) / 1024)
  bitmap.close?.()
  return { dataUrl, width, height, kb, brightness, warnings }
}

export async function addDraftImage(slot: ImageSlot, file: File): Promise<DraftImage> {
  const compressed = await compressImage(file)
  const draft = getDraft() ?? newDraft('photo')
  const key = `draft-${draft.id}-${slot}`
  await idbPut('images', key, compressed.dataUrl)
  const latest = getDraft() ?? draft
  const existing = latest.images.find((i) => i.slot === slot)
  // 旧图 key 与新图相同时新值已覆盖旧值，不能删；只有 key 不同才清理旧图
  if (existing && existing.key !== key) await idbDel('images', existing.key)
  const image: DraftImage = {
    slot,
    key,
    name: file.name,
    width: compressed.width,
    height: compressed.height,
    kb: compressed.kb,
    brightness: Math.round(compressed.brightness),
    warnings: compressed.warnings,
  }
  // 换图后清空旧识别结果，进入下一步时重新自动识别
  saveDraft({
    ...latest,
    mode: latest.mode === 'manual' ? 'photo' : latest.mode === 'example' ? 'photo' : latest.mode,
    images: [...latest.images.filter((i) => i.slot !== slot), image],
    recognition: undefined,
    confirmed: false,
  })
  return image
}

export async function loadDraftImage(key: string): Promise<string | null> {
  return (await idbGet<string>('images', key)) ?? null
}

export async function removeDraftImage(slot: ImageSlot): Promise<void> {
  const draft = getDraft()
  if (!draft) return
  const img = draft.images.find((i) => i.slot === slot)
  if (img) await idbDel('images', img.key)
  const latest = getDraft() ?? draft
  saveDraft({ ...latest, images: latest.images.filter((i) => i.slot !== slot), recognition: undefined, confirmed: false })
}

/* ============ 核验历史 ============ */

export interface HistoryRecord {
  id: string
  at: string
  name: string
  category?: string
  source: ProductData['source']
  claimCount: number
  status: Outcome
  sentence: string
  product: ProductData
}

const HISTORY_KEY = 'history'
const HISTORY_LIMIT = 60

export function listHistory(): HistoryRecord[] {
  return readKV<HistoryRecord[]>(HISTORY_KEY, [])
}

export interface HistoryDisplayRecord extends HistoryRecord {
  ruledCount: number
  unruledCount: number
  liveStatus: Outcome
  liveSentence: string
}

/** 用当前规则库重算历史记录摘要：旧记录里未收录的宣称不再显示成“证据不足” */
export function withLiveHistory(rec: HistoryRecord): HistoryDisplayRecord {
  const ev = evaluateProduct(rec.product)
  const { ruled, unruled } = splitClaimsByRule(ev.claims)
  return {
    ...rec,
    ruledCount: ruled.length,
    unruledCount: unruled.length,
    liveStatus: ev.summary.status,
    liveSentence: ev.summary.sentence,
  }
}

export function pushHistory(product: ProductData): HistoryRecord {
  const ev = evaluateProduct(product)
  const rec: HistoryRecord = {
    id: product.id,
    at: new Date().toISOString(),
    name: product.name,
    category: product.category,
    source: product.source,
    claimCount: product.claims.length,
    status: ev.summary.status,
    sentence: ev.summary.sentence,
    product,
  }
  const list = [rec, ...listHistory().filter((r) => r.id !== rec.id)].slice(0, HISTORY_LIMIT)
  writeKV(HISTORY_KEY, list)
  return rec
}

export function getHistory(id: string): HistoryRecord | undefined {
  return listHistory().find((r) => r.id === id)
}

export function clearHistory(): void {
  writeKV(HISTORY_KEY, [])
}

/* ============ 商家端 ============ */

export type BusinessType = 'prepackaged' | 'fresh_drink' | 'bakery' | 'dining' | 'produce' | 'canteen'

export interface BusinessTypeInfo {
  id: BusinessType
  name: string
  desc: string
  applicable: string[]
  notApplicable: string[]
  suggest: string
}

export const BUSINESS_TYPES: BusinessTypeInfo[] = [
  {
    id: 'prepackaged',
    name: '预包装食品',
    desc: '有厂名厂址、配料表和营养成分表的包装食品',
    applicable: ['GB 7718 标签完整性', 'GB 28050 含量声称', '致敏物质标示'],
    notApplicable: [],
    suggest: '三项自查全部适用。',
  },
  {
    id: 'fresh_drink',
    name: '现制饮品',
    desc: '现场制作的茶饮、咖啡、果汁等',
    applicable: ['配料公示', '致敏物质提示', '糖度 / 规格说明'],
    notApplicable: ['GB 28050 含量声称', '强制营养成分表'],
    suggest: '优先把配料和致敏提示做到位，含量声称不按预包装口径判。',
  },
  {
    id: 'bakery',
    name: '烘焙 / 糕点',
    desc: '现烤面包、蛋糕、饼干等',
    applicable: ['配料公示', '致敏物质提示', '保质期与储存说明'],
    notApplicable: ['GB 28050 含量声称'],
    suggest: '现制现售优先公示配料与致敏提示；预包装糕点另按预包装口径自查。',
  },
  {
    id: 'dining',
    name: '餐饮',
    desc: '餐厅菜品、快餐、小吃',
    applicable: ['致敏物质提示', '菜品配料说明'],
    notApplicable: ['GB 28050 含量声称', '强制营养成分表'],
    suggest: '重点是致敏提示与菜品配料说明。',
  },
  {
    id: 'produce',
    name: '生鲜 / 散装',
    desc: '水果蔬菜、散装称重食品',
    applicable: ['产地与储存说明', '致敏物质提示'],
    notApplicable: ['GB 28050 含量声称', '配料表'],
    suggest: '重点是产地、储存与称重标签说明。',
  },
  {
    id: 'canteen',
    name: '食堂档口',
    desc: '学校、企事业食堂的档口',
    applicable: ['致敏物质提示', '菜品配料说明', '留样与公示说明'],
    notApplicable: ['GB 28050 含量声称'],
    suggest: '重点是致敏提示、菜品配料说明与公示。',
  },
]

export interface MerchantBusiness {
  nickname: string
  shopName: string
  type: BusinessType
  createdAt: string
  /** 以下为可选公示信息（商家自述，用户端透明公示展示） */
  address?: string
  owner?: string
  contact?: string
  scCode?: string
  standardCodes?: string[]
  intro?: string
  promise?: string
  updatedAt?: string
}

export interface MerchantProduct {
  id: string
  name: string
  spec: string
  category: string
  basis: Basis
  nutrition: Nutrition
  ingredientsText: string
  claims: ProductClaim[]
  /** 商家自行声明的致敏物质（八类 id） */
  allergenDeclared: string[]
  version: number
  updatedAt: string
  /** 公示状态：一旦生成不可远程失效，改版需重新生成 */
  public?: {
    d: string
    generatedAt: string
    version: number
    length: number
    trimmed: string[]
  }
  /** 问与答（预设问答对，随码展示，最多 3 条） */
  faq?: { q: string; a: string }[]
  /** 商家自述字段，不做核验 */
  scCode?: string
  standardCode?: string
  /** 从示例商品载入的体验档案（合成数据） */
  sample?: boolean
  note?: string
  /** 商品图 / 标签图（本地路径或 public 下的绝对路径） */
  images?: { front?: string; back?: string }
}

const BUSINESS_KEY = 'merchant:business'
const PRODUCTS_KEY = 'merchant:products'
const VERSIONS_KEY = 'merchant:versions'

export function getBusiness(): MerchantBusiness | null {
  return readKV<MerchantBusiness | null>(BUSINESS_KEY, null)
}

export function setBusiness(b: MerchantBusiness): void {
  writeKV(BUSINESS_KEY, b)
}

export function listProducts(): MerchantProduct[] {
  return readKV<MerchantProduct[]>(PRODUCTS_KEY, [])
}

export function getProduct(id: string): MerchantProduct | undefined {
  return listProducts().find((p) => p.id === id)
}

export interface ProductVersion {
  id: string
  productId: string
  version: number
  at: string
  snapshot: MerchantProduct
}

export function listVersions(productId?: string): ProductVersion[] {
  const all = readKV<ProductVersion[]>(VERSIONS_KEY, [])
  return productId ? all.filter((v) => v.productId === productId) : all
}

/** 版本快照去掉内嵌 dataURL 图片，避免每次保存都把整张 base64 图复制进历史版本占用 localStorage 配额 */
function snapshotForVersion(p: MerchantProduct): MerchantProduct {
  if (!p.images) return p
  const keep = (v?: string) => (v && !v.startsWith('data:') ? v : undefined)
  const front = keep(p.images.front)
  const back = keep(p.images.back)
  if (!front && !back) return { ...p, images: undefined }
  return { ...p, images: { ...(front ? { front } : {}), ...(back ? { back } : {}) } }
}

export function upsertProduct(input: Omit<MerchantProduct, 'version' | 'updatedAt'> & { version?: number }): MerchantProduct {
  const list = listProducts()
  const existing = list.find((p) => p.id === input.id)
  const next: MerchantProduct = {
    ...input,
    version: (existing?.version ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  }
  writeKV(PRODUCTS_KEY, [next, ...list.filter((p) => p.id !== next.id)])
  writeKV(VERSIONS_KEY, [{ id: uid(), productId: next.id, version: next.version, at: next.updatedAt, snapshot: snapshotForVersion(next) }, ...listVersions()].slice(0, 200))
  return next
}

export function productToData(p: MerchantProduct, business?: MerchantBusiness | null): ProductData {
  return {
    id: p.id,
    name: p.name,
    spec: p.spec || undefined,
    category: p.category || undefined,
    basis: p.basis,
    nutrition: p.nutrition,
    ingredientsText: p.ingredientsText,
    claims: p.claims,
    allergens: p.allergenDeclared,
    source: 'merchant',
    reviewed: false,
    shopName: business?.shopName,
    scCode: p.scCode || undefined,
    images: p.images ? { ...p.images } : undefined,
  }
}

export function buildPublicPayload(p: MerchantProduct, business?: MerchantBusiness | null): EncodeResult {
  const ev = evaluateProduct(productToData(p, business))
  return encodePayload({
    name: p.name,
    spec: p.spec,
    category: p.category,
    shopName: business?.shopName,
    ingredientsText: p.ingredientsText,
    nutrition: p.nutrition,
    basis: p.basis,
    claims: p.claims,
    allergenIds: ev.allergens.filter((a) => a.confidence === 'high').map((a) => a.classId),
    faq: p.faq,
  })
}

export function publishProduct(id: string, business?: MerchantBusiness | null): MerchantProduct | undefined {
  const p = getProduct(id)
  if (!p) return undefined
  const encoded = buildPublicPayload(p, business)
  const next: MerchantProduct = {
    ...p,
    public: {
      d: encoded.d,
      generatedAt: new Date().toISOString(),
      version: p.version,
      length: encoded.length,
      trimmed: encoded.trimmed,
    },
    version: p.version + 1,
    updatedAt: new Date().toISOString(),
  }
  writeKV(PRODUCTS_KEY, [next, ...listProducts().filter((x) => x.id !== id)])
  writeKV(VERSIONS_KEY, [{ id: uid(), productId: next.id, version: next.version, at: next.updatedAt, snapshot: snapshotForVersion(next) }, ...listVersions()].slice(0, 200))
  return next
}

export function publicUrl(d: string): string {
  if (typeof window === 'undefined') return `/m?d=${d}`
  return `${window.location.origin}/m?d=${d}`
}

/* ============ 用户本机内容 ============ */

export const NOTE_TAGS = [
  '好吃想回购',
  '口味偏甜',
  '口味偏咸',
  '口感惊喜',
  '热量有点高',
  '与上次一致',
  '包装改版',
  '配料有变化',
  '营养表有变化',
  '买后核对无误',
  '存疑待查',
]

export interface Note {
  id: string
  productId: string
  productName: string
  /** 口语化感受/评论，例如“这个糖好好吃，只不过热量有点高” */
  text?: string
  tags: string[]
  at: string
  /** 作者昵称（社区共享笔记与本机笔记都可展示） */
  author?: string
  /** 基础“有帮助”数量；本机点赞另存，不覆盖这里 */
  likes?: number
}

export interface Contribution {
  id: string
  at: string
  status: '草稿'
  /** correction：从结果页「纠错 / 补充」带入；contribution：直接去贡献页新建 */
  kind?: 'correction' | 'contribution'
  product: ProductData
}

export interface ShoppingList {
  id: string
  name: string
  items: { id: string; name: string; productId?: string; done: boolean }[]
}

export interface DiaryEntry {
  date: string
  meals: { slot: '早餐' | '午餐' | '晚餐' | '加餐'; items: { name: string; grams: number; kcal: number }[] }[]
}

/** 体重记录：同一成员同一天只保留一条，可带可选腰围（cm） */
export interface WeightRecord {
  id: string
  memberId: string
  date: string
  weightKg: number
  waistCm: number | null
}

export interface ProfileMember {
  id: string
  label: string
  age: number | null
  sex: 'male' | 'female' | null
  heightCm: number | null
  weightKg: number | null
  activity: 'light' | 'moderate' | 'active'
  allergens: string[]
}

export interface GoalProgress {
  goalId: string
  startedAt: string
  days: string[]
}

export interface QuizResult {
  id: string
  at: string
  score: number
  total: number
}

const K = {
  notes: 'notes',
  noteLikes: 'community:note-likes',
  contributions: 'contributions',
  lists: 'lists',
  diary: 'diary',
  weightRecords: 'weight:records',
  profile: 'profile',
  goals: 'goals',
  quiz: 'quiz',
  favorites: 'favorites',
  claimKeeps: 'merchant:claim-keeps',
}

export const listNotes = () => readKV<Note[]>(K.notes, [])
export const addNote = (n: Omit<Note, 'id' | 'at' | 'likes'>) => {
  const next: Note = { ...n, id: uid(), at: new Date().toISOString(), likes: 0 }
  writeKV(K.notes, [next, ...listNotes()])
  return next
}

export const listLikedNotes = () => readKV<string[]>(K.noteLikes, [])
export const toggleLikedNote = (id: string) => {
  const current = listLikedNotes()
  const liked = current.includes(id)
  writeKV(K.noteLikes, liked ? current.filter((x) => x !== id) : [id, ...current])
  return !liked
}

export const listContributions = () => readKV<Contribution[]>(K.contributions, [])
export const addContribution = (product: ProductData, kind: 'correction' | 'contribution' = 'contribution') => {
  const next: Contribution = { id: uid(), at: new Date().toISOString(), status: '草稿', kind, product }
  writeKV(K.contributions, [next, ...listContributions()])
  return next
}

export const listLists = () => readKV<ShoppingList[]>(K.lists, [])
export const saveLists = (lists: ShoppingList[]) => writeKV(K.lists, lists)

export const getDiary = (date: string) => readKV<DiaryEntry>(`${K.diary}:${date}`, { date, meals: [] })
export const saveDiary = (entry: DiaryEntry) => writeKV(`${K.diary}:${entry.date}`, entry)
export const listDiaryDates = () => readKV<string[]>(`${K.diary}:dates`, [])

export const getProfile = () => readKV<{ nickname: string; members: ProfileMember[] }>(K.profile, { nickname: '', members: [] })
export const saveProfile = (p: { nickname: string; members: ProfileMember[] }) => writeKV(K.profile, p)

export const listWeightRecords = () => readKV<WeightRecord[]>(K.weightRecords, [])
export const saveWeightRecords = (records: WeightRecord[]) => writeKV(K.weightRecords, records)

export const listGoals = () => readKV<GoalProgress[]>(K.goals, [])
export const saveGoals = (g: GoalProgress[]) => writeKV(K.goals, g)

export const listQuiz = () => readKV<QuizResult[]>(K.quiz, [])
export const addQuiz = (score: number, total: number) => {
  const next: QuizResult = { id: uid(), at: new Date().toISOString(), score, total }
  writeKV(K.quiz, [next, ...listQuiz()])
  return next
}

export const listFavorites = () => readKV<string[]>(K.favorites, [])
export const toggleFavorite = (productId: string) => {
  const cur = listFavorites()
  const next = cur.includes(productId) ? cur.filter((x) => x !== productId) : [productId, ...cur]
  writeKV(K.favorites, next)
  return next
}

/* ============ 商家声称留痕（本机）：已确认保留原表述 / 撤回 ============ */

export interface ClaimKeepRecord {
  id: string
  productId: string
  productName: string
  productVersion: number
  claimText: string
  action: 'keep' | 'withdraw'
  reason: string
  at: string
}

export const listClaimKeeps = () => readKV<ClaimKeepRecord[]>(K.claimKeeps, [])

export function addClaimKeep(input: Omit<ClaimKeepRecord, 'id' | 'at'>): ClaimKeepRecord {
  const next: ClaimKeepRecord = { ...input, id: uid(), at: new Date().toISOString() }
  writeKV(K.claimKeeps, [next, ...listClaimKeeps()].slice(0, 500))
  return next
}

/** 某条声称最近一次留痕（数组按时间倒序存放） */
export function latestClaimKeep(records: ClaimKeepRecord[], productId: string, claimText: string): ClaimKeepRecord | undefined {
  return records.find((r) => r.productId === productId && r.claimText === claimText)
}

export function claimKeepHistory(records: ClaimKeepRecord[], productId: string, claimText: string): ClaimKeepRecord[] {
  return records.filter((r) => r.productId === productId && r.claimText === claimText)
}

export function todayStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 把 ISO 时间转成设备本地日期键（YYYY-MM-DD），与页面本地日期显示保持一致 */
export function localDateKey(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/* ============ 摄入记录（本机） ============ */

export interface IntakeRecord {
  date: string
  waterMl: number
  fruitG: number
  vegG: number
  saltG: number
  oilG: number
}

export const getIntake = (date: string) => readKV<IntakeRecord>(`intake:${date}`, { date, waterMl: 0, fruitG: 0, vegG: 0, saltG: 0, oilG: 0 })
export const saveIntake = (r: IntakeRecord) => {
  writeKV(`intake:${r.date}`, r)
  const dates = readKV<string[]>('intake:dates', [])
  if (!dates.includes(r.date)) writeKV('intake:dates', [r.date, ...dates].slice(0, 120))
}
export const listIntakeDates = () => readKV<string[]>('intake:dates', [])

/* ============ 标签变更（本机：两次核验的差异） ============ */

export interface ChangeDiff {
  productId: string
  name: string
  from: string
  to: string
  fields: { field: string; before: string; after: string }[]
}

export function diffProducts(a: ProductData, b: ProductData): ChangeDiff['fields'] {
  const out: ChangeDiff['fields'] = []
  const push = (field: string, before: unknown, after: unknown) => {
    const x = before === null || before === undefined || before === '' ? '未标示' : String(before)
    const y = after === null || after === undefined || after === '' ? '未标示' : String(after)
    if (x !== y) out.push({ field, before: x, after: y })
  }
  push('名称', a.name, b.name)
  push('规格', a.spec, b.spec)
  push('配料表', a.ingredientsText, b.ingredientsText)
  push('声称', a.claims.map((c) => c.text).join('、'), b.claims.map((c) => c.text).join('、'))
  const keys = ['energyKcal', 'protein', 'fat', 'saturatedFat', 'transFat', 'carb', 'sugar', 'fiber', 'sodium', 'cholesterol'] as const
  for (const k of keys) push(k, (a.nutrition as Record<string, unknown>)[k], (b.nutrition as Record<string, unknown>)[k])
  return out
}
