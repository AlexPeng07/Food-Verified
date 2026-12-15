/**
 * 首次进入时补齐本机演示数据：
 * - 模拟用户「我爱吃吃」的本机档案/日记/摄入/历史/收藏/清单/挑战/笔记/贡献等；
 * - 模拟商家「良心食品小作坊」的店铺资料、5 件完整产品、历史版本、公示码、留痕与工坊草稿；
 * - 只在本机对应 key 缺失或为空时写入，不覆盖用户已有数据。
 */
import { evaluateProduct } from './engine'
import { buildPublicPayload, type HistoryRecord, type MerchantProduct, type ProductVersion } from './models'
import { archiveProducts, challenges, foodReference, ingredients } from './seed'
import { listKVKeys, readKV, writeKV } from './store'
import type { ProductData } from './types'
import {
  DEMO_COMMUNITY_NOTES,
  DEMO_MERCHANT_BUSINESS,
  DEMO_MERCHANT_PRODUCT_SEEDS,
  DEMO_USER,
} from './demoData'

const SEED_VERSION = 'demo:seed:v9'
const SHOP_ID = 'shop-liangxin'

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function dateStr(offset: number): string {
  const d = new Date()
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}

function isoAt(daysAgo: number, hour: number, minute: number): string {
  const d = new Date()
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo, hour, minute, 0)
  return x.toISOString()
}

function hasNonEmpty(key: string): boolean {
  if (!listKVKeys().includes(key)) return false
  const v = readKV<unknown>(key, null)
  if (v === null || v === undefined) return false
  if (Array.isArray(v)) return v.length > 0
  if (typeof v === 'object') return Object.keys(v as Record<string, unknown>).length > 0
  if (typeof v === 'string') return v.trim().length > 0
  return true
}

function seedIfEmpty<T>(key: string, value: T): void {
  if (!hasNonEmpty(key)) writeKV(key, value)
}

function foodItem(name: string, grams: number) {
  const ref = foodReference.find((f) => f.name === name) ?? foodReference[0]
  const kcal = ref ? Math.round(ref.energyKcal * (grams / 100)) : 0
  return { name: ref ? ref.name : name, grams, kcal }
}

function seedUserDiary(): void {
  const dayMenus: { slot: '早餐' | '午餐' | '晚餐' | '加餐'; items: { name: string; grams: number }[] }[][] = [
    [
      { slot: '早餐', items: [{ name: '燕麦片', grams: 50 }, { name: '纯牛奶（代表值，全脂）', grams: 200 }, { name: '鸡蛋（代表值）', grams: 50 }] },
      { slot: '午餐', items: [{ name: '米饭（蒸，代表值）', grams: 180 }, { name: '鸡胸脯肉', grams: 120 }, { name: '菠菜（鲜）[赤根菜]', grams: 150 }] },
      { slot: '晚餐', items: [{ name: '豆腐（代表值）', grams: 150 }, { name: '番茄[西红柿]', grams: 150 }, { name: '面条（生，代表值）', grams: 80 }] },
      { slot: '加餐', items: [{ name: '苹果（代表值）', grams: 150 }] },
    ],
    [
      { slot: '早餐', items: [{ name: '馒头（代表值）', grams: 100 }, { name: '豆浆', grams: 250 }, { name: '鸡蛋（代表值）', grams: 50 }] },
      { slot: '午餐', items: [{ name: '米饭（蒸，代表值）', grams: 200 }, { name: '草鱼[白鲩，草包鱼]', grams: 120 }, { name: '大白菜（代表值）', grams: 180 }] },
      { slot: '晚餐', items: [{ name: '甘薯（红心）[山芋，红薯]', grams: 160 }, { name: '鸡蛋（代表值）', grams: 50 }, { name: '黄瓜（鲜）[胡瓜]', grams: 150 }] },
      { slot: '加餐', items: [{ name: '酸奶（代表值）', grams: 150 }] },
    ],
    [
      { slot: '早餐', items: [{ name: '饼干（均值）', grams: 40 }, { name: '纯牛奶（代表值，全脂）', grams: 200 }] },
      { slot: '午餐', items: [{ name: '面条（生，代表值）', grams: 120 }, { name: '牛肉（代表值）', grams: 100 }, { name: '番茄[西红柿]', grams: 150 }] },
      { slot: '晚餐', items: [{ name: '米饭（蒸，代表值）', grams: 150 }, { name: '豆腐（代表值）', grams: 160 }, { name: '菠菜（鲜）[赤根菜]', grams: 150 }] },
      { slot: '加餐', items: [{ name: '香蕉[甘蕉]', grams: 100 }] },
    ],
  ]

  const dates: string[] = []
  for (let i = 0; i < 7; i += 1) {
    const date = dateStr(i)
    dates.push(date)
    const key = `diary:${date}`
    if (hasNonEmpty(key)) continue
    const template = dayMenus[i % dayMenus.length]
    const meals = template.map((m) => ({
      slot: m.slot,
      items: m.items.map((it) => foodItem(it.name, it.grams)),
    }))
    writeKV(key, { date, meals })
  }
  seedIfEmpty('diary:dates', dates)
}

function seedUserIntake(): void {
  const dates: string[] = []
  const rows = [
    { waterMl: 1650, fruitG: 260, vegG: 420, saltG: 5.2, oilG: 24 },
    { waterMl: 1500, fruitG: 300, vegG: 380, saltG: 4.8, oilG: 26 },
    { waterMl: 1800, fruitG: 220, vegG: 450, saltG: 5.6, oilG: 22 },
    { waterMl: 1700, fruitG: 280, vegG: 410, saltG: 5.0, oilG: 25 },
    { waterMl: 1550, fruitG: 240, vegG: 390, saltG: 5.4, oilG: 23 },
  ]
  for (let i = 0; i < rows.length; i += 1) {
    const date = dateStr(i)
    dates.push(date)
    seedIfEmpty(`intake:${date}`, { date, ...rows[i] })
  }
  seedIfEmpty('intake:dates', dates)
}

function seedUserHistory(): HistoryRecord[] {
  const ids = ['arch-02', 'arch-13', 'arch-34', 'arch-31', 'arch-43', 'arch-40', 'arch-45', 'arch-01']
  const records: HistoryRecord[] = []
  ids.forEach((id, i) => {
    const product = archiveProducts.find((p) => p.id === id)
    if (!product) return
    const ev = evaluateProduct(product)
    records.push({
      id: product.id,
      at: isoAt(i % 6, 9 + (i % 4), 12 + i),
      name: product.name,
      category: product.category,
      source: product.source,
      claimCount: product.claims.length,
      status: ev.summary.status,
      sentence: ev.summary.sentence,
      product,
    })
  })

  // 同一件商品的旧版本记录：给「标签变更」页提供可对比的真实使用痕迹
  const addOlder = (baseId: string, oldId: string, daysAgo: number, changes: { ingredientsText?: string; nutrition?: Record<string, number> }) => {
    const base = archiveProducts.find((p) => p.id === baseId)
    if (!base) return
    const oldProduct: ProductData = {
      ...base,
      id: oldId,
      ingredientsText: changes.ingredientsText ?? base.ingredientsText,
      nutrition: { ...base.nutrition, ...(changes.nutrition ?? {}) },
    }
    const ev = evaluateProduct(oldProduct)
    records.push({
      id: oldId,
      at: isoAt(daysAgo, 10, 15),
      name: base.name,
      category: base.category,
      source: base.source,
      claimCount: oldProduct.claims.length,
      status: ev.summary.status,
      sentence: ev.summary.sentence,
      product: oldProduct,
    })
  }
  addOlder('arch-43', 'arch-43-v1', 14, {
    ingredientsText: '水、白砂糖、二氧化碳、焦糖色、磷酸、咖啡因、食用香精',
    nutrition: { energyKcal: 45, sugar: 11.8, carb: 11.8 },
  })
  addOlder('arch-01', 'arch-01-v1', 18, {
    ingredientsText: '面饼: 小麦粉, 精炼棕榈油, 食用盐；调味粉包: 白砂糖, 食用盐, 增味剂(谷氨酸钠)',
    nutrition: { energyKcal: 465, sodium: 520 },
  })
  return records.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
}

function buildMerchantData() {
  const business = { ...DEMO_MERCHANT_BUSINESS }
  const nowIso = new Date().toISOString()
  const products: MerchantProduct[] = []
  const versions: ProductVersion[] = []
  DEMO_MERCHANT_PRODUCT_SEEDS.forEach((seed, idx) => {
    const current: MerchantProduct = {
      ...seed,
      version: 3,
      updatedAt: isoAt((idx % 4) + 1, 10 + idx, 20),
      scCode: seed.scCode ?? business.scCode,
      faq: seed.faq ? seed.faq.map((f) => ({ ...f })) : [],
    }
    const encoded = buildPublicPayload(current, business)
    current.public = {
      d: encoded.d,
      generatedAt: current.updatedAt,
      version: 3,
      length: encoded.length,
      trimmed: encoded.trimmed,
    }
    products.push(current)

    const makeOld = (version: number, daysAgo: number, delta: number): ProductVersion => {
      const snap: MerchantProduct = {
        ...current,
        version,
        updatedAt: isoAt(daysAgo, 9, 30),
        public: version === 3 ? current.public : undefined,
        nutrition: {
          ...current.nutrition,
          sodium: typeof current.nutrition.sodium === 'number' ? current.nutrition.sodium + delta * 8 : current.nutrition.sodium,
          sugar: typeof current.nutrition.sugar === 'number' && current.nutrition.sugar > 0 ? Number((current.nutrition.sugar + delta * 0.6).toFixed(1)) : current.nutrition.sugar,
        },
      }
      return {
        id: `demo-ver-${seed.id}-${version}`,
        productId: seed.id,
        version,
        at: snap.updatedAt,
        snapshot: snap,
      }
    }
    versions.push(makeOld(3, 0, 0), makeOld(2, 14, 1), makeOld(1, 31, 2))
  })
  return { business, products, versions, nowIso }
}

function seedMerchant(): void {
  const { business, products, versions } = buildMerchantData()
  seedIfEmpty('identity:merchant', {
    visitorId: 'demo-merchant-liangxin',
    nickname: business.nickname,
    createdAt: business.createdAt,
  })
  if (!hasNonEmpty('merchant:business')) writeKV('merchant:business', business)
  seedIfEmpty('merchant:products', products)
  seedIfEmpty('merchant:versions', versions)

  const existingKeeps = readKV<unknown[]>('merchant:claim-keeps', [])
  if (!existingKeeps.length) {
    writeKV('merchant:claim-keeps', [
      {
        id: 'keep-demo-1',
        productId: 'shop-oat-crisp',
        productName: '良心小铺 原味燕麦脆',
        productVersion: 3,
        claimText: '高膳食纤维',
        action: 'keep',
        reason: '每 100g 膳食纤维 8.6g，逐条核对后保留原表述。',
        at: isoAt(2, 14, 10),
      },
      {
        id: 'keep-demo-2',
        productId: 'shop-cake',
        productName: '良心小铺 红枣核桃糕',
        productVersion: 3,
        claimText: '无糖',
        action: 'withdraw',
        reason: '营养表标示糖 32g/100g，正在改版去掉该声称，改为定量表述。',
        at: isoAt(1, 16, 25),
      },
    ])
  }

  const studioDrafts = readKV<unknown[]>('merchant:studio-drafts', [])
  if (!studioDrafts.length) {
    writeKV('merchant:studio-drafts', [
      {
        id: 'studio-demo-2',
        productId: 'shop-oat-crisp',
        productName: '良心小铺 原味燕麦脆',
        from: '高膳食纤维',
        to: '每 100g 含膳食纤维 8.6g',
        note: '保留原意并补充定量标示，改版后重新生成公示码。',
        at: isoAt(3, 11, 20),
      },
      {
        id: 'studio-demo-1',
        productId: 'shop-cake',
        productName: '良心小铺 红枣核桃糕',
        from: '无糖',
        to: '红枣核桃糕（每 100g 含糖 32g）',
        note: '明确标示糖含量，去掉与营养表不一致的“无糖”表述，改版后重新生成公示码。',
        at: isoAt(1, 17, 5),
      },
    ])
  }

  seedIfEmpty('merchant:nrv:shop-oat-crisp', {
    energy: '5',
    protein: '16',
    fat: '19',
    carb: '23',
    sodium: '5',
  })
}

/**
 * 补充演示数据（幂等）：在应用启动时调用一次。
 * 若 localStorage 中已有对应业务数据，不会覆盖。
 */
export function ensureDemoSeed(): void {
  if (typeof window === 'undefined') return
  try {
    if (localStorage.getItem(`food-verified:${SEED_VERSION}`) === '1') return
    // 用户档案与身体信息
    seedIfEmpty('identity:user', {
      visitorId: 'demo-user-ichichi',
      nickname: DEMO_USER.nickname,
      createdAt: '2026-11-08T08:00:00.000Z',
    })
    if (!hasNonEmpty('profile')) {
      writeKV('profile', {
        nickname: DEMO_USER.nickname,
        members: [
          {
            id: 'me-demo',
            label: '我自己',
            age: 26,
            sex: 'female',
            heightCm: 165,
            weightKg: 55,
            activity: 'light',
            allergens: ['milk'],
          },
          {
            id: 'family-demo',
            label: '家人 A',
            age: 58,
            sex: 'male',
            heightCm: 172,
            weightKg: 68,
            activity: 'light',
            allergens: ['milk'],
          },
        ],
      })
    }
    seedIfEmpty('profile:current', 'me-demo')
    const extra = readKV<Record<string, unknown>>('profile:extra', {})
    const mergedExtra = {
      ...extra,
      'me-demo': extra['me-demo'] ?? { waistCm: 68, neckCm: 31, hipCm: 92, goal: 'maintain', special: [] },
      'family-demo': extra['family-demo'] ?? { waistCm: 88, neckCm: 38, hipCm: 96, goal: 'maintain', special: [] },
    }
    if (!hasNonEmpty('profile:extra')) writeKV('profile:extra', mergedExtra)

    seedUserDiary()
    seedUserIntake()
    seedIfEmpty('history', seedUserHistory())
    seedIfEmpty('favorites', ['arch-34', 'arch-43', 'arch-31', 'arch-40', 'arch-45'])
    seedIfEmpty('notes', [
      {
        id: 'note-mine-1',
        productId: 'arch-01',
        productName: 'Indomie 营多捞面（原味）方便面',
        tags: ['与上次一致', '买后核对无误'],
        at: isoAt(3, 18, 20),
      },
      {
        id: 'note-mine-2',
        productId: 'arch-34',
        productName: '卫龙 魔芋爽（香辣味）',
        tags: ['配料有变化', '存疑待查'],
        at: isoAt(1, 20, 10),
      },
    ])
    const favProduct = archiveProducts.find((p) => p.id === 'arch-13') ?? archiveProducts[0]
    const crowdProduct = archiveProducts.find((p) => p.id === 'arch-31') ?? archiveProducts[0]
    if (favProduct && crowdProduct) {
      seedIfEmpty('contributions', [
        {
          id: 'contrib-demo-1',
          at: isoAt(2, 11, 5),
          status: '本机草稿',
          kind: 'correction',
          product: { ...favProduct },
        },
        {
          id: 'contrib-demo-2',
          at: isoAt(4, 16, 40),
          status: '本机草稿',
          kind: 'contribution',
          product: { ...crowdProduct },
        },
      ])
    }
    seedIfEmpty('lists', [
      {
        id: 'list-weekly-demo',
        name: '本周采购',
        items: [
          { id: 'li-1', name: '纯牛奶（代表值，全脂）', done: true },
          { id: 'li-2', name: '燕麦片', done: true },
          { id: 'li-3', name: '番茄[西红柿]', done: false },
          { id: 'li-4', name: '鸡胸脯肉', done: false },
          { id: 'li-5', name: '良心小铺 全麦苏打饼干', productId: 'shop-cracker', done: false },
        ],
      },
      {
        id: 'list-snack-demo',
        name: '周末小零食',
        items: [
          { id: 'li-6', name: '良心小铺 原味燕麦脆', productId: 'shop-oat-crisp', done: false },
          { id: 'li-7', name: '良心小铺 低糖燕麦牛奶', productId: 'shop-oat-milk', done: true },
        ],
      },
    ])
    const last7 = Array.from({ length: 7 }, (_, i) => dateStr(i))
    if (!hasNonEmpty('goals') && challenges.length) {
      writeKV('goals', [
        { goalId: 'g-sodium', startedAt: dateStr(6), days: last7.slice(0, 5) },
        { goalId: 'g-variety', startedAt: dateStr(6), days: last7 },
        { goalId: 'g-sugar', startedAt: dateStr(6), days: last7.slice(0, 3) },
      ])
    }
    seedIfEmpty('quiz', [
      { id: 'quiz-demo-1', at: isoAt(4, 21, 10), score: 11, total: 12 },
      { id: 'quiz-demo-2', at: isoAt(2, 21, 30), score: 12, total: 12 },
    ])
    seedIfEmpty('recent:ingredients', ingredients.slice(0, 4).map((x) => x.name))
    seedIfEmpty('mascot:chat:user', [
      {
        id: 'chat-demo-u1',
        role: 'user',
        text: '番茄的嘌呤和 GI 是多少？',
        at: isoAt(0, 8, 20),
      },
      {
        id: 'chat-demo-a1',
        role: 'assistant',
        text: '番茄每 100g 嘌呤约 17mg，属于低嘌呤；GI 分级为低。它的能量也不高，每 100g 约 15 kcal。',
        at: isoAt(0, 8, 20),
        source: 'local',
        suggestions: ['番茄怎么吃更好？', '鸡蛋的蛋白质和嘌呤是多少？'],
        actions: [{ label: '去食物库', to: '/foods' }],
      },
    ])
    seedIfEmpty('ai:hub:user', [
      {
        id: 'aihub-demo-u1',
        role: 'user',
        text: '无糖需要满足什么条件？',
        at: Date.parse(isoAt(1, 20, 15)),
      },
      {
        id: 'aihub-demo-a1',
        role: 'assistant',
        text: '按现行 GB 28050—2011 附录 C，“无糖”要求每 100 g(mL) 含糖 ≤ 0.5 g；如果按“份”标示，也要同时满足每 100 g(mL) 的条件。[S1] 对照营养成分表里的“糖”一行就能核。',
        at: Date.parse(isoAt(1, 20, 15)),
        source: 'local',
        used: [1],
        sources: [
          {
            id: 'claim-sugar.free',
            kind: 'claim',
            title: '声称规则：无糖',
            snippet: '糖 ≤ 0.5 g/100 g(mL)，按份标示时也须同时满足每 100 g(mL) 条件。',
            ref: 'GB 28050—2011 附录 C',
            to: '/claims?q=无糖',
          },
        ],
        suggestions: ['0 蔗糖能说成无糖吗？', '低钠的阈值是多少？'],
        actions: [
          { label: '看声称词典', to: '/claims' },
          { label: '去食物库', to: '/foods' },
        ],
      },
    ])

    // 商家端
    seedMerchant()

    // 社区演示钩子：保留共享内容与演示标记
    seedIfEmpty('demo:community-notes', DEMO_COMMUNITY_NOTES)
    seedIfEmpty('demo:shared-shop', { id: SHOP_ID, shopName: DEMO_MERCHANT_BUSINESS.shopName })

    localStorage.setItem(`food-verified:${SEED_VERSION}`, '1')
  } catch {
    /* 存储不可用时静默跳过 */
  }
}
