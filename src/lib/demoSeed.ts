/**
 * 示例账号数据装载（仅在引导中明确选择「示例用户 / 示例商家」时调用）：
 * - `applyDemoUser`：装载社区用户「我爱吃吃」的档案 / 日记 / 摄入 / 历史 / 收藏 / 清单 / 挑战 / 笔记 / 纠错 / 贡献 / 对话；
 * - `applyDemoMerchant`：装载商家「良心食品小作坊」的店铺资料、5 件完整产品、历史版本、公示码、留痕、文案草稿、营养声明与消费者反馈；
 * - 新用户首次进入不会自动写入任何演示记录或预置数据。
 */
import { evaluateProduct } from './engine'
import { buildPublicPayload, type HistoryRecord, type MerchantProduct, type ProductVersion, type ProfileMember } from './models'
import { archiveProducts, challenges, foodReference, ingredients } from './seed'
import { listKVKeys, readKV, removeKV, writeKV } from './store'
import { isOnboardingDone } from './onboarding'
import type { ProductData } from './types'
import {
  DEMO_MERCHANT_BUSINESS,
  DEMO_MERCHANT_FEEDBACK,
  DEMO_MERCHANT_PRODUCT_SEEDS,
  DEMO_USER,
  DEMO_USER_NOTES,
} from './demoData'
import type { Note } from './models'

const SEED_VERSION = 'demo:seed:v12'
/** 供「清空个人数据」保留示例装载标记 */
export const DEMO_SEED_KEY = SEED_VERSION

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

function seedIfEmpty<T>(key: string, value: T, force = false): void {
  if (force || !hasNonEmpty(key)) writeKV(key, value)
}

function foodItem(name: string, grams: number) {
  const ref = foodReference.find((f) => f.name === name) ?? foodReference[0]
  const kcal = ref ? Math.round(ref.energyKcal * (grams / 100)) : 0
  return { name: ref ? ref.name : name, grams, kcal }
}

const DEMO_DAY_MENUS: { slot: '早餐' | '午餐' | '晚餐' | '加餐'; items: { name: string; grams: number }[] }[][] = [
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

const DEMO_INTAKE_ROWS = [
  { waterMl: 1650, fruitG: 260, vegG: 420, saltG: 5.2, oilG: 24 },
  { waterMl: 1500, fruitG: 300, vegG: 380, saltG: 4.8, oilG: 26 },
  { waterMl: 1800, fruitG: 220, vegG: 450, saltG: 5.6, oilG: 22 },
  { waterMl: 1700, fruitG: 280, vegG: 410, saltG: 5.0, oilG: 25 },
  { waterMl: 1550, fruitG: 240, vegG: 390, saltG: 5.4, oilG: 23 },
  { waterMl: 1750, fruitG: 250, vegG: 430, saltG: 5.1, oilG: 24 },
  { waterMl: 1620, fruitG: 230, vegG: 400, saltG: 5.3, oilG: 25 },
]

/** 示例用户「我爱吃吃」近 6 周的体重与腰围记录，最后一条与档案里的 55 kg / 68 cm 对齐 */
const DEMO_WEIGHT_ROWS = [
  { daysAgo: 42, weightKg: 57.2, waistCm: 70.5 },
  { daysAgo: 35, weightKg: 56.8, waistCm: 70.0 },
  { daysAgo: 28, weightKg: 56.5, waistCm: 69.5 },
  { daysAgo: 21, weightKg: 56.1, waistCm: 69.0 },
  { daysAgo: 14, weightKg: 55.8, waistCm: 68.5 },
  { daysAgo: 7, weightKg: 55.4, waistCm: 68.2 },
  { daysAgo: 0, weightKg: 55.0, waistCm: 68.0 },
]

function seedUserDiary(force: boolean): void {
  const dates: string[] = []
  for (let i = 0; i < 7; i += 1) {
    const date = dateStr(i)
    dates.push(date)
    const key = `diary:${date}`
    if (!force && hasNonEmpty(key)) continue
    const template = DEMO_DAY_MENUS[i % DEMO_DAY_MENUS.length]
    const meals = template.map((m) => ({
      slot: m.slot,
      items: m.items.map((it) => foodItem(it.name, it.grams)),
    }))
    writeKV(key, { date, meals })
  }
  seedIfEmpty('diary:dates', dates, force)
}

function seedUserIntake(force: boolean): void {
  const dates: string[] = []
  for (let i = 0; i < DEMO_INTAKE_ROWS.length; i += 1) {
    const date = dateStr(i)
    dates.push(date)
    seedIfEmpty(`intake:${date}`, { date, ...DEMO_INTAKE_ROWS[i] }, force)
  }
  seedIfEmpty('intake:dates', dates, force)
}

function seedUserWeight(force: boolean): void {
  const records = DEMO_WEIGHT_ROWS.map((row, i) => ({
    id: `wt-demo-${i + 1}`,
    memberId: 'me-demo',
    date: dateStr(row.daysAgo),
    weightKg: row.weightKg,
    waistCm: row.waistCm,
  }))
  seedIfEmpty('weight:records', records, force)
}

function seedUserHistory(force: boolean): void {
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
  records.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  seedIfEmpty('history', records, force)
}

function buildMerchantData() {
  const business = { ...DEMO_MERCHANT_BUSINESS }
  const nowIso = new Date().toISOString()
  const products: MerchantProduct[] = []
  const versions: ProductVersion[] = []
  DEMO_MERCHANT_PRODUCT_SEEDS.forEach((seed, idx) => {
    const current: MerchantProduct = {
      ...seed,
      sample: true,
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

const DEMO_NRV: Record<string, Record<string, string>> = {
  'shop-oat-crisp': { energy: '5', protein: '16', fat: '19', carb: '23', sodium: '5' },
  'shop-oat-milk': { energy: '1', protein: '5', fat: '3', carb: '2', sodium: '2' },
  'shop-cracker': { energy: '5', protein: '14', fat: '24', carb: '22', sodium: '6' },
  'shop-sauce': { energy: '1', protein: '5', fat: '4', carb: '8', sodium: '7' },
  'shop-cake': { energy: '5', protein: '10', fat: '21', carb: '21', sodium: '4' },
}

function seedMerchant(force: boolean): void {
  const { business, products, versions } = buildMerchantData()
  seedIfEmpty(
    'identity:merchant',
    {
      visitorId: 'demo-merchant-liangxin',
      nickname: business.nickname,
      createdAt: business.createdAt,
    },
    force,
  )
  seedIfEmpty('merchant:business', business, force)
  seedIfEmpty('merchant:products', products, force)
  seedIfEmpty('merchant:versions', versions, force)

  seedIfEmpty(
    'merchant:claim-keeps',
    [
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
      {
        id: 'keep-demo-3',
        productId: 'shop-oat-crisp',
        productName: '良心小铺 原味燕麦脆',
        productVersion: 3,
        claimText: '低钠',
        action: 'keep',
        reason: '钠 95mg/100g，满足低钠 ≤120mg/100g 的条件，保留原表述。',
        at: isoAt(4, 10, 40),
      },
      {
        id: 'keep-demo-4',
        productId: 'shop-cracker',
        productName: '良心小铺 全麦苏打饼干',
        productVersion: 3,
        claimText: '高膳食纤维',
        action: 'keep',
        reason: '膳食纤维 6.4g/100g，达到高膳食纤维 ≥6g/100g 的条件。',
        at: isoAt(5, 15, 15),
      },
      {
        id: 'keep-demo-5',
        productId: 'shop-sauce',
        productName: '良心小铺 香菇拌饭酱',
        productVersion: 3,
        claimText: '0 添加防腐剂',
        action: 'withdraw',
        reason: '按 GB 7718—2025 4.4.2.2，不得使用“不添加/不使用”及其同义语，改版替换为定量表述。',
        at: isoAt(3, 9, 50),
      },
    ],
    force,
  )

  seedIfEmpty(
    'merchant:studio-drafts',
    [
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
      {
        id: 'studio-demo-3',
        productId: 'shop-sauce',
        productName: '良心小铺 香菇拌饭酱',
        from: '0 添加防腐剂',
        to: '不添加防腐剂',
        note: '先记录待改表述，2025 版实施后不得使用同义语，需继续改为定量说明。',
        at: isoAt(4, 13, 35),
      },
      {
        id: 'studio-demo-4',
        productId: 'shop-oat-milk',
        productName: '良心小铺 低糖燕麦牛奶',
        from: '0 添加蔗糖',
        to: '每 100mL 含糖 4.2g',
        note: '把“0 添加蔗糖”改为可对照营养表的定量表述。',
        at: isoAt(2, 15, 45),
      },
      {
        id: 'studio-demo-5',
        productId: 'shop-cracker',
        productName: '良心小铺 全麦苏打饼干',
        from: '低钠',
        to: '每 100g 含钠 110mg',
        note: '保留低钠含义的同时补充具体数值，方便消费者对照营养表。',
        at: isoAt(6, 10, 30),
      },
    ],
    force,
  )

  for (const [productId, nrv] of Object.entries(DEMO_NRV)) {
    seedIfEmpty(`merchant:nrv:${productId}`, nrv, force)
  }

  seedIfEmpty(
    'merchant:draft',
    {
      id: 'shop-sesame-ball-draft',
      name: '良心小铺 低糖黑芝麻丸',
      spec: '120g',
      category: '休闲食品',
      basis: { type: '100g', netContent: 120, netUnit: 'g' },
      nutrition: {
        energyKcal: 432,
        protein: 14.2,
        fat: 24.6,
        saturatedFat: 3.8,
        transFat: 0,
        carb: 38.5,
        sugar: 6.4,
        fiber: 9.8,
        sodium: 46,
      },
      ingredientsText: '黑芝麻、黑豆、核桃仁、赤藓糖醇、蜂蜜、鸡蛋',
      claims: [{ id: 'fiber.high', text: '高膳食纤维' }],
      allergenDeclared: ['egg', 'nut'],
      faq: [
        { q: '一颗芝麻丸大概多少克？', a: '每颗约 10g，每 100g 约 432 kcal，可按食用颗数折算。' },
        { q: '甜味来自哪里？', a: '甜味来自赤藓糖醇与少量蜂蜜，每 100g 标示糖 6.4g。' },
      ],
      scCode: business.scCode,
      standardCode: 'GB/T 20980',
      note: '新品打样中，配方与标签文案确认后再发布公示码。',
    },
    force,
  )

  seedIfEmpty('merchant:feedback', DEMO_MERCHANT_FEEDBACK, force)

  seedIfEmpty(
    'mascot:chat:merchant',
    [
      {
        id: 'chat-demo-m1',
        role: 'user',
        text: '产品改版后，原来的公示二维码还能继续用吗？',
        at: isoAt(1, 9, 12),
      },
      {
        id: 'chat-demo-m2',
        role: 'assistant',
        text: '旧码仍可解码，但展示的是生成时的版本与日期快照。改版后需要重新生成公示码并重新印刷，确保消费者扫到的是最新版本。',
        at: isoAt(1, 9, 12),
        source: 'local',
        suggestions: ['公示码怎么重新生成？', '改版记录在哪里查看？'],
        actions: [
          { label: '去公示与二维码', to: '/merchant/public' },
          { label: '看版本历史', to: '/merchant/history' },
        ],
      },
      {
        id: 'chat-demo-m3',
        role: 'user',
        text: '红枣核桃糕的“无糖”声称为什么需要改？',
        at: isoAt(1, 10, 5),
      },
      {
        id: 'chat-demo-m4',
        role: 'assistant',
        text: '这款产品营养表标示糖 32g/100g，“无糖”要求糖 ≤0.5g/100g(mL)，两者不一致。建议改为定量表述“每 100g 含糖 32g”，并在文案工坊留痕。',
        at: isoAt(1, 10, 5),
        source: 'local',
        suggestions: ['帮我拟一个替代表述', '低糖声称需要满足什么条件？'],
        actions: [
          { label: '去文案工坊', to: '/merchant/label-studio' },
          { label: '看声称自查', to: '/merchant/check/claim' },
        ],
      },
      {
        id: 'chat-demo-m5',
        role: 'user',
        text: '原味燕麦脆的“低钠”和“高膳食纤维”都站得住吗？',
        at: isoAt(2, 14, 30),
      },
      {
        id: 'chat-demo-m6',
        role: 'assistant',
        text: '原味燕麦脆标示钠 95mg/100g，满足低钠 ≤120mg/100g；膳食纤维 8.6g/100g，满足高膳食纤维 ≥6g/100g。两项保留原表述即可，建议在留痕中写明核对依据。',
        at: isoAt(2, 14, 30),
        source: 'local',
        suggestions: ['香菇拌饭酱的“0 添加防腐剂”要怎么改？', '营养标签的 NRV% 怎么算？'],
        actions: [
          { label: '去声称自查', to: '/merchant/check/claim' },
          { label: '看营养标签', to: '/merchant/nutrition-label' },
        ],
      },
      {
        id: 'chat-demo-m7',
        role: 'user',
        text: '“0 添加防腐剂”在新版标准下还能用吗？',
        at: isoAt(2, 16, 8),
      },
      {
        id: 'chat-demo-m8',
        role: 'assistant',
        text: 'GB 7718—2025 4.4.2.2 自 2027-03-16 实施，不得使用“不添加/不使用”及其同义语。香菇拌饭酱的这句话建议改为定量说明，例如“每 100g 含防腐剂 0g”，并以配料表实际内容为准。',
        at: isoAt(2, 16, 8),
        source: 'local',
        suggestions: ['2025 新标还有哪些过渡期差异？', '帮我检查配料表顺序'],
        actions: [
          { label: '去文案工坊', to: '/merchant/label-studio' },
          { label: '看标准更新提醒', to: '/merchant/standard-watch' },
        ],
      },
    ],
    force,
  )
}

function seedUser(force: boolean): void {
  seedIfEmpty(
    'identity:user',
    {
      visitorId: 'demo-user-ichichi',
      nickname: DEMO_USER.nickname,
      createdAt: '2026-11-08T08:00:00.000Z',
    },
    force,
  )
  if (force || !hasNonEmpty('profile')) {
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
        {
          id: 'family-b',
          label: '家人 B',
          age: 54,
          sex: 'female',
          heightCm: 160,
          weightKg: 57,
          activity: 'moderate',
          allergens: ['egg', 'peanut'],
        },
        {
          id: 'family-c',
          label: '家人 C',
          age: 16,
          sex: 'male',
          heightCm: 174,
          weightKg: 60,
          activity: 'active',
          allergens: [],
        },
        {
          id: 'family-d',
          label: '家人 D',
          age: 30,
          sex: 'female',
          heightCm: 158,
          weightKg: 50,
          activity: 'moderate',
          allergens: ['egg'],
        },
      ],
    })
  }
  seedIfEmpty('profile:current', 'me-demo', force)
  const extra = readKV<Record<string, unknown>>('profile:extra', {})
  const mergedExtra = {
    ...extra,
    'me-demo': extra['me-demo'] ?? { waistCm: 68, neckCm: 31, hipCm: 92, goal: 'maintain', special: [] },
    'family-demo': extra['family-demo'] ?? { waistCm: 88, neckCm: 38, hipCm: 96, goal: 'maintain', special: [] },
    'family-b': extra['family-b'] ?? { waistCm: 74, neckCm: 32, hipCm: 94, goal: 'lose', special: [] },
    'family-c': extra['family-c'] ?? { waistCm: 70, neckCm: 33, hipCm: 86, goal: 'gain', special: [] },
    'family-d': extra['family-d'] ?? { waistCm: 66, neckCm: 30, hipCm: 90, goal: 'maintain', special: [] },
  }
  if (force || !hasNonEmpty('profile:extra')) writeKV('profile:extra', mergedExtra)

  seedUserDiary(force)
  seedUserIntake(force)
  seedUserWeight(force)
  seedUserHistory(force)

  seedIfEmpty('favorites', ['arch-34', 'arch-43', 'arch-31', 'arch-40', 'arch-45'], force)
  if (force || !hasNonEmpty('notes')) {
    writeKV('notes', DEMO_USER_NOTES.map((n) => ({ ...n, tags: [...n.tags] })))
  } else {
    // 旧版本示例笔记没有口语化正文：保留用户自己写的笔记，只把示例笔记升级为完整版本
    const existing = readKV<Note[]>('notes', [])
    const demoNotes = existing.filter((n) => n.id.startsWith('note-mine-'))
    const needsUpgrade = !demoNotes.length || demoNotes.some((n) => !n.text)
    if (needsUpgrade) {
      const custom = existing.filter((n) => !n.id.startsWith('note-mine-'))
      writeKV('notes', [...DEMO_USER_NOTES.map((n) => ({ ...n, tags: [...n.tags] })), ...custom])
    }
  }

  const pick = (id: string) => archiveProducts.find((p) => p.id === id) ?? archiveProducts[0]
  seedIfEmpty(
    'contributions',
    [
      {
        id: 'contrib-demo-1',
        at: isoAt(2, 11, 5),
        status: '草稿',
        kind: 'correction',
        product: { ...pick('arch-13') },
      },
      {
        id: 'contrib-demo-2',
        at: isoAt(4, 16, 40),
        status: '草稿',
        kind: 'contribution',
        product: { ...pick('arch-31') },
      },
      {
        id: 'contrib-demo-3',
        at: isoAt(5, 9, 30),
        status: '草稿',
        kind: 'correction',
        product: { ...pick('arch-02') },
      },
      {
        id: 'contrib-demo-4',
        at: isoAt(7, 20, 15),
        status: '草稿',
        kind: 'contribution',
        product: { ...pick('arch-34') },
      },
      {
        id: 'contrib-demo-5',
        at: isoAt(9, 14, 50),
        status: '草稿',
        kind: 'correction',
        product: { ...pick('arch-40') },
      },
    ],
    force,
  )

  seedIfEmpty(
    'lists',
    [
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
          { id: 'li-8', name: '良心小铺 全麦苏打饼干', productId: 'shop-cracker', done: false },
          { id: 'li-9', name: '良心小铺 香菇拌饭酱', productId: 'shop-sauce', done: false },
          { id: 'li-10', name: '良心小铺 红枣核桃糕', productId: 'shop-cake', done: false },
        ],
      },
      {
        id: 'list-light-demo',
        name: '轻食备货',
        items: [
          { id: 'li-11', name: '西兰花', done: false },
          { id: 'li-12', name: '鸡胸脯肉', done: false },
          { id: 'li-13', name: '鸡蛋（代表值）', done: true },
          { id: 'li-14', name: '苹果（代表值）', done: false },
          { id: 'li-15', name: '酸奶（代表值）', done: false },
        ],
      },
    ],
    force,
  )

  const last7 = Array.from({ length: 7 }, (_, i) => dateStr(i))
  if (force || !hasNonEmpty('goals')) {
    const ids = challenges.map((c) => c.id)
    writeKV(
      'goals',
      ids.map((goalId, i) => ({
        goalId,
        startedAt: dateStr(6),
        days: goalId === 'g-sugar' ? last7.slice(0, 3) : last7.slice(0, Math.max(1, 7 - i)),
      })),
    )
  }
  seedIfEmpty(
    'quiz',
    [
      { id: 'quiz-demo-1', at: isoAt(8, 21, 10), score: 10, total: 12 },
      { id: 'quiz-demo-2', at: isoAt(6, 21, 25), score: 11, total: 12 },
      { id: 'quiz-demo-3', at: isoAt(4, 20, 40), score: 12, total: 12 },
      { id: 'quiz-demo-4', at: isoAt(2, 21, 30), score: 11, total: 12 },
      { id: 'quiz-demo-5', at: isoAt(0, 20, 50), score: 12, total: 12 },
    ],
    force,
  )
  seedIfEmpty(
    'recent:ingredients',
    ingredients.slice(0, 8).map((x) => x.name),
    force,
  )
  seedIfEmpty(
    'progress:terms',
    ingredients.slice(0, 12).map((x) => x.name),
    force,
  )
  seedIfEmpty('progress:labelViews', 24, force)
  seedIfEmpty('progress:shareCards', 2, force)

  seedIfEmpty(
    'mascot:chat:user',
    [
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
        suggestions: ['番茄怎么吃更好？', '鸡蛋的蛋白质和嘌呤是多少？', '今天早餐蛋白质够了吗？'],
        actions: [{ label: '去食物库', to: '/foods' }],
      },
      {
        id: 'chat-demo-u2',
        role: 'user',
        text: '今天早餐吃了燕麦片和鸡蛋，蛋白质够吗？',
        at: isoAt(0, 8, 24),
      },
      {
        id: 'chat-demo-a2',
        role: 'assistant',
        text: '今天早餐记录里燕麦片 50g 加鸡蛋 50g，大约提供 14g 蛋白质。按你的身体参考，全天蛋白质参考区间约 55–66g，午餐和晚餐再各安排一份优质蛋白会更从容。',
        at: isoAt(0, 8, 24),
        source: 'local',
        suggestions: ['午餐怎么搭配更均衡？', '豆浆和牛奶的蛋白质差多少？'],
        actions: [
          { label: '看今日分析', to: '/analysis' },
          { label: '去饮食日记', to: '/diary' },
        ],
      },
      {
        id: 'chat-demo-u3',
        role: 'user',
        text: '无糖饮料里的赤藓糖醇算糖吗？',
        at: isoAt(0, 8, 28),
      },
      {
        id: 'chat-demo-a3',
        role: 'assistant',
        text: '赤藓糖醇属于糖醇，不属于 GB 28050 所定义的“糖”，所以无糖饮料常用它提供甜味。它仍会产生少量能量，具体数值以营养成分表标示为准。',
        at: isoAt(0, 8, 28),
        source: 'local',
        suggestions: ['无糖需要满足什么条件？', '“0 蔗糖”和“无糖”有什么区别？'],
        actions: [{ label: '看声称词典', to: '/claims' }],
      },
      {
        id: 'chat-demo-u4',
        role: 'user',
        text: '低钠饼干怎么挑？',
        at: isoAt(1, 19, 10),
      },
      {
        id: 'chat-demo-a4',
        role: 'assistant',
        text: '先看营养成分表的钠：每 100g 钠 ≤120mg 才能使用“低钠”表述；如果是按份标示，要先折算到每 100g 再判断。配料表里如果同时出现食盐、酱油、谷氨酸钠，也要一起留意。',
        at: isoAt(1, 19, 10),
        source: 'local',
        suggestions: ['成全麦苏打饼干的钠是多少？', '低盐和低钠是一回事吗？'],
        actions: [
          { label: '去商家公示', to: '/shops' },
          { label: '看声称词典', to: '/claims' },
        ],
      },
    ],
    force,
  )

  seedIfEmpty(
    'ai:hub:user',
    [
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
        suggestions: ['0 蔗糖能说成无糖吗？', '低钠的阈值是多少？', '“0 添加”有什么限制？'],
        actions: [
          { label: '看声称词典', to: '/claims' },
          { label: '去食物库', to: '/foods' },
        ],
      },
      {
        id: 'aihub-demo-u2',
        role: 'user',
        text: '饮料配料里的焦糖色是什么？',
        at: Date.parse(isoAt(1, 20, 18)),
      },
      {
        id: 'aihub-demo-a2',
        role: 'assistant',
        text: '焦糖色属于食品添加剂中的着色剂，按 GB 2760 的功能类别用于调整食品色泽。[S1] 在配料表中看到它时，可以结合产品类别查看对应的使用范围与限量要求。[S2]',
        at: Date.parse(isoAt(1, 20, 18)),
        source: 'local',
        used: [1, 2],
        sources: [
          {
            id: 'add-caramel',
            kind: 'additive',
            title: '焦糖色',
            snippet: '着色剂，CNS 08.032（以词库收录为准），用于调整食品色泽。',
            ref: 'GB 2760 附录 A',
            to: '/additives?q=焦糖色',
          },
          {
            id: 'std-2760',
            kind: 'standard',
            title: 'GB 2760—2024 食品安全国家标准 食品添加剂使用标准',
            snippet: '规定食品添加剂的使用原则、允许使用的品种、使用范围及最大使用量。',
            ref: 'GB 2760—2024',
            to: '/standards',
          },
        ],
        suggestions: ['焦糖色和焦糖是一回事吗？', '配料表里的食品添加剂要怎么读？', '磷酸在可乐里起什么作用？'],
        actions: [
          { label: '查添加剂', to: '/additives?q=焦糖色' },
          { label: '看标准条款库', to: '/standards' },
        ],
      },
      {
        id: 'aihub-demo-u3',
        role: 'user',
        text: '配料表前三位怎么看？',
        at: Date.parse(isoAt(2, 21, 5)),
      },
      {
        id: 'aihub-demo-a3',
        role: 'assistant',
        text: '配料表总体按加入量从高到低排列，前三位通常是这款食品中占比最高的原料。[S1] 但加入量不超过 2% 的配料可以不按顺序排列，所以排在后面的配料不一定都很少。[S2]',
        at: Date.parse(isoAt(2, 21, 5)),
        source: 'local',
        used: [1, 2],
        sources: [
          {
            id: 'std-7718-ing',
            kind: 'standard',
            title: 'GB 7718—2011 4.1.3.1.2 配料表排列顺序',
            snippet: '各种配料应按制造或加工食品时加入量的递减顺序一一排列；加入量不超过 2% 的配料可以不按递减顺序排列。',
            ref: 'GB 7718—2011',
            to: '/standards',
          },
          {
            id: 'topic-ingredients',
            kind: 'topic',
            title: '配料表阅读方法',
            snippet: '先看前三位原料，再对照声称与营养成分表。',
            ref: '平台科普专题',
            to: '/topics',
          },
        ],
        suggestions: ['0 蔗糖能说成无糖吗？', '反式脂肪 0 就是完全没有吗？', '低钠的阈值是多少？'],
        actions: [
          { label: '看标准条款库', to: '/standards' },
          { label: '看科普专题', to: '/topics' },
        ],
      },
    ],
    force,
  )
}

const EXPLICIT_USER_FLAG = 'food-verified:demo:explicit:user'
const EXPLICIT_MERCHANT_FLAG = 'food-verified:demo:explicit:merchant'
const DEMO_MEMBER_IDS = new Set(['me-demo', 'family-demo', 'family-b', 'family-c', 'family-d'])
const DEMO_HISTORY_IDS = new Set(['arch-02', 'arch-13', 'arch-34', 'arch-31', 'arch-43', 'arch-40', 'arch-45', 'arch-01', 'arch-43-v1', 'arch-01-v1'])
const DEMO_FAVORITE_IDS = new Set(['arch-34', 'arch-43', 'arch-31', 'arch-40', 'arch-45'])
const DEMO_LIST_IDS = new Set(['list-weekly-demo', 'list-snack-demo', 'list-light-demo'])
const DEMO_PRODUCT_IDS = new Set(DEMO_MERCHANT_PRODUCT_SEEDS.map((p) => p.id))
const DEMO_FEEDBACK_IDS = new Set(DEMO_MERCHANT_FEEDBACK.map((f) => f.id))

function writeOrRemoveList(key: string, list: unknown[]): void {
  if (list.length) writeKV(key, list)
  else removeKV(key)
}

function filterStoredList<T>(key: string, keep: (item: T) => boolean): void {
  const raw = readKV<T[]>(key, [])
  if (!Array.isArray(raw)) return
  const next = raw.filter(keep)
  if (next.length !== raw.length) writeOrRemoveList(key, next)
}

/** 一键进入示例用户「我爱吃吃」：装载完整的用户侧示例数据（覆盖用户侧示例 key） */
export function applyDemoUser(): void {
  if (typeof window === 'undefined') return
  try {
    seedUser(true)
    localStorage.setItem(`food-verified:${SEED_VERSION}`, '1')
    localStorage.setItem(EXPLICIT_USER_FLAG, '1')
  } catch {
    /* 存储不可用时静默跳过 */
  }
}

/** 一键进入示例商家「良心食品小作坊」：装载完整的商家侧示例数据（覆盖商家侧示例 key） */
export function applyDemoMerchant(): void {
  if (typeof window === 'undefined') return
  try {
    seedMerchant(true)
    localStorage.setItem(`food-verified:${SEED_VERSION}`, '1')
    localStorage.setItem(EXPLICIT_MERCHANT_FLAG, '1')
  } catch {
    /* 存储不可用时静默跳过 */
  }
}

function isLegacyExplicitDemoUser(): boolean {
  if (!isOnboardingDone('user')) return false
  const profile = readKV<{ nickname?: string; members?: { id?: string }[] }>('profile', {})
  const members = Array.isArray(profile.members) ? profile.members : []
  return members.some((m) => m?.id === 'me-demo') && profile.nickname === DEMO_USER.nickname
}

function isLegacyExplicitDemoMerchant(): boolean {
  if (!isOnboardingDone('merchant')) return false
  const business = readKV<{ shopName?: string } | null>('merchant:business', null)
  return Boolean(business && business.shopName === DEMO_MERCHANT_BUSINESS.shopName)
}

function cleanupLegacyUserSeed(): void {
  const profile = readKV<{ nickname?: string; members?: ProfileMember[] }>('profile', {})
  const members = Array.isArray(profile.members) ? profile.members : []
  const identity = readKV<{ visitorId?: string; nickname?: string } | null>('identity:user', null)
  const history = readKV<{ id?: string }[]>('history', [])
  const notes = readKV<{ id?: string }[]>('notes', [])
  const hasSeed =
    members.some((m) => DEMO_MEMBER_IDS.has(String(m?.id ?? ''))) ||
    identity?.visitorId === 'demo-user-ichichi' ||
    (Array.isArray(history) && history.some((h) => DEMO_HISTORY_IDS.has(String(h?.id ?? '')))) ||
    (Array.isArray(notes) && notes.some((n) => String(n?.id ?? '').startsWith('note-mine-')))
  if (!hasSeed) return

  const ownNickname = Boolean(profile.nickname && profile.nickname !== DEMO_USER.nickname)
  const keptMembers: ProfileMember[] = members.filter((m) => !DEMO_MEMBER_IDS.has(String(m?.id ?? ''))).map((m) => ({ ...m }))
  const demoMain = members.find((m) => m?.id === 'me-demo')
  if (demoMain && ownNickname) {
    const keepHeight = demoMain.heightCm !== null && demoMain.heightCm !== undefined && demoMain.heightCm !== 165
    const keepWeight = demoMain.weightKg !== null && demoMain.weightKg !== undefined && demoMain.weightKg !== 55
    const keepAge = demoMain.age !== null && demoMain.age !== undefined && demoMain.age !== 26
    const keepSex = demoMain.sex === 'male' ? 'male' : null
    const keepActivity = demoMain.activity === 'moderate' || demoMain.activity === 'active' ? demoMain.activity : 'light'
    const hasOwnAllergens =
      Array.isArray(demoMain.allergens) && JSON.stringify(demoMain.allergens) !== JSON.stringify(['milk'])
    if (keepHeight || keepWeight || keepAge || keepSex || hasOwnAllergens) {
      keptMembers.unshift({
        id: 'member-self',
        label: '我自己',
        age: keepAge ? demoMain.age : null,
        sex: keepSex,
        heightCm: keepHeight ? demoMain.heightCm : null,
        weightKg: keepWeight ? demoMain.weightKg : null,
        activity: keepActivity,
        allergens: hasOwnAllergens ? [...demoMain.allergens] : [],
      })
    }
  }
  writeKV('profile', { ...profile, nickname: ownNickname ? profile.nickname : '', members: keptMembers })
  const extra = readKV<Record<string, unknown>>('profile:extra', {})
  if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
    let changed = false
    for (const id of DEMO_MEMBER_IDS) {
      if (id in extra) {
        delete extra[id]
        changed = true
      }
    }
    if (changed) {
      if (Object.keys(extra).length) writeKV('profile:extra', extra)
      else removeKV('profile:extra')
    }
  }
  const currentId = readKV<string>('profile:current', '')
  if (!currentId || !keptMembers.some((m) => m.id === currentId)) {
    if (keptMembers[0]) writeKV('profile:current', keptMembers[0].id)
    else removeKV('profile:current')
  }
  if (identity && identity.visitorId === 'demo-user-ichichi' && !ownNickname) removeKV('identity:user')

  filterStoredList<{ id?: string }>('history', (h) => !DEMO_HISTORY_IDS.has(String(h?.id ?? '')))
  filterStoredList<{ id?: string }>('notes', (n) => !String(n?.id ?? '').startsWith('note-mine-'))
  filterStoredList<{ id?: string }>('contributions', (c) => !String(c?.id ?? '').startsWith('contrib-demo-'))
  filterStoredList<string>('favorites', (id) => !DEMO_FAVORITE_IDS.has(String(id)))
  filterStoredList<{ id?: string }>('lists', (l) => !DEMO_LIST_IDS.has(String(l?.id ?? '')))
  filterStoredList<{ id?: string }>('quiz', (q) => !String(q?.id ?? '').startsWith('quiz-demo-'))
  filterStoredList<{ id?: string }>('mascot:chat:user', (m) => !String(m?.id ?? '').startsWith('chat-demo-'))
  filterStoredList<{ id?: string }>('ai:hub:user', (m) => !String(m?.id ?? '').startsWith('aihub-demo-'))
  filterStoredList<{ id?: string }>('weight:records', (r) => !String(r?.id ?? '').startsWith('wt-demo-'))

  const goals = readKV<{ goalId?: string; startedAt?: string }[]>('goals', [])
  if (Array.isArray(goals) && goals.length === challenges.length) {
    const goalIds = new Set(challenges.map((c) => c.id))
    const started = goals[0]?.startedAt
    if (goals.every((g) => goalIds.has(String(g?.goalId ?? '')) && g?.startedAt === started)) removeKV('goals')
  }

  const demoRecent = new Set(ingredients.slice(0, 8).map((x) => x.name))
  filterStoredList<string>('recent:ingredients', (name) => !demoRecent.has(String(name)))
  const demoTerms = new Set(ingredients.slice(0, 12).map((x) => x.name))
  filterStoredList<string>('progress:terms', (name) => !demoTerms.has(String(name)))
  const labelViews = Number(readKV<number>('progress:labelViews', 0))
  if (Number.isFinite(labelViews) && labelViews >= 24) {
    if (labelViews - 24 > 0) writeKV('progress:labelViews', labelViews - 24)
    else removeKV('progress:labelViews')
  }
  const shareCards = Number(readKV<number>('progress:shareCards', 0))
  if (Number.isFinite(shareCards) && shareCards >= 2) {
    if (shareCards - 2 > 0) writeKV('progress:shareCards', shareCards - 2)
    else removeKV('progress:shareCards')
  }

  const demoMeals = new Set(
    DEMO_DAY_MENUS.map((template) =>
      JSON.stringify(
        template.map((m) => ({
          slot: m.slot,
          items: m.items.map((it) => foodItem(it.name, it.grams)),
        })),
      ),
    ),
  )
  const diaryDates = readKV<string[]>('diary:dates', [])
  if (Array.isArray(diaryDates)) {
    const keptDates = diaryDates.filter((date) => {
      const entry = readKV<{ meals?: unknown } | null>(`diary:${date}`, null)
      if (!entry || typeof entry !== 'object') return true
      const isDemo = demoMeals.has(JSON.stringify(entry.meals ?? []))
      if (isDemo) removeKV(`diary:${date}`)
      return !isDemo
    })
    if (keptDates.length !== diaryDates.length) {
      if (keptDates.length) writeKV('diary:dates', keptDates)
      else removeKV('diary:dates')
    }
  }

  const demoIntake = new Set(DEMO_INTAKE_ROWS.map((r) => JSON.stringify(r)))
  const intakeDates = readKV<string[]>('intake:dates', [])
  if (Array.isArray(intakeDates)) {
    const keptDates = intakeDates.filter((date) => {
      const entry = readKV<Record<string, unknown> | null>(`intake:${date}`, null)
      if (!entry || typeof entry !== 'object') return true
      const rest = { ...entry }
      delete rest.date
      const isDemo = demoIntake.has(JSON.stringify(rest))
      if (isDemo) removeKV(`intake:${date}`)
      return !isDemo
    })
    if (keptDates.length !== intakeDates.length) {
      if (keptDates.length) writeKV('intake:dates', keptDates)
      else removeKV('intake:dates')
    }
  }
}

function cleanupLegacyMerchantSeed(): void {
  const business = readKV<{ shopName?: string; nickname?: string } | null>('merchant:business', null)
  const identity = readKV<{ visitorId?: string; nickname?: string } | null>('identity:merchant', null)
  const products = readKV<{ id?: string }[]>('merchant:products', [])
  const keeps = readKV<{ id?: string }[]>('merchant:claim-keeps', [])
  const drafts = readKV<{ id?: string }[]>('merchant:studio-drafts', [])
  const feedback = readKV<{ id?: string }[]>('merchant:feedback', [])
  const hasSeed =
    Boolean(business && business.shopName === DEMO_MERCHANT_BUSINESS.shopName) ||
    identity?.visitorId === 'demo-merchant-liangxin' ||
    (Array.isArray(products) && products.some((p) => DEMO_PRODUCT_IDS.has(String(p?.id ?? '')))) ||
    (Array.isArray(keeps) && keeps.some((k) => String(k?.id ?? '').startsWith('keep-demo-'))) ||
    (Array.isArray(drafts) && drafts.some((d) => String(d?.id ?? '').startsWith('studio-demo-'))) ||
    (Array.isArray(feedback) && feedback.some((f) => DEMO_FEEDBACK_IDS.has(String(f?.id ?? ''))))
  if (!hasSeed) return

  filterStoredList<{ id?: string }>('merchant:products', (p) => !DEMO_PRODUCT_IDS.has(String(p?.id ?? '')))
  filterStoredList<{ id?: string; productId?: string }>(
    'merchant:versions',
    (v) => !String(v?.id ?? '').startsWith('demo-ver-') && !DEMO_PRODUCT_IDS.has(String(v?.productId ?? '')),
  )
  filterStoredList<{ id?: string }>('merchant:claim-keeps', (k) => !String(k?.id ?? '').startsWith('keep-demo-'))
  filterStoredList<{ id?: string }>('merchant:studio-drafts', (d) => !String(d?.id ?? '').startsWith('studio-demo-'))
  filterStoredList<{ id?: string }>('merchant:feedback', (f) => !DEMO_FEEDBACK_IDS.has(String(f?.id ?? '')))
  filterStoredList<{ id?: string }>('mascot:chat:merchant', (m) => !String(m?.id ?? '').startsWith('chat-demo-m'))
  for (const id of DEMO_PRODUCT_IDS) removeKV(`merchant:nrv:${id}`)
  const draft = readKV<{ id?: string } | null>('merchant:draft', null)
  if (draft && draft.id === 'shop-sesame-ball-draft') removeKV('merchant:draft')
  if (business && business.shopName === DEMO_MERCHANT_BUSINESS.shopName) removeKV('merchant:business')
  if (identity && identity.visitorId === 'demo-merchant-liangxin' && identity.nickname === DEMO_MERCHANT_BUSINESS.nickname) {
    removeKV('identity:merchant')
  }
}

/**
 * 兼容清理旧版本启动时自动写入的演示数据：
 * - 浏览器若在旧版本里自动装满过示例用户 / 示例商家记录，首次加载时只移除示例成员、示例产品、示例反馈、示例日记等示例痕迹，
 *   保留用户自己添加的内容；若用户当时明确点过「以示例用户 / 商家进入查看」，则只打上标记，不清除示例数据。
 * - 新访客没有旧种子标记，不会触发任何写入。
 */
export function cleanupLegacyDemoSeed(): void {
  if (typeof window === 'undefined') return
  try {
    if (localStorage.getItem(`food-verified:${SEED_VERSION}`) !== '1') return
    const userExplicit = localStorage.getItem(EXPLICIT_USER_FLAG) === '1' || isLegacyExplicitDemoUser()
    const merchantExplicit = localStorage.getItem(EXPLICIT_MERCHANT_FLAG) === '1' || isLegacyExplicitDemoMerchant()
    if (userExplicit) localStorage.setItem(EXPLICIT_USER_FLAG, '1')
    else cleanupLegacyUserSeed()
    if (merchantExplicit) localStorage.setItem(EXPLICIT_MERCHANT_FLAG, '1')
    else cleanupLegacyMerchantSeed()
    removeKV('demo:community-notes')
    removeKV('demo:shared-shop')
    localStorage.removeItem(`food-verified:${SEED_VERSION}`)
  } catch {
    /* 存储不可用时静默跳过 */
  }
}
