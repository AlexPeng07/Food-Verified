/**
 * 模拟账号与共享内容：社区用户「我爱吃吃」与商家「良心食品小作坊」。
 * 这些数据作为社区共享内容展示，同时用于首次进入时补齐本机演示数据，让平台各页面呈现真实使用痕迹。
 */
import type { MerchantBusiness, MerchantProduct, Note } from './models'

export const DEMO_USER = {
  nickname: '我爱吃吃',
  tagline: '爱看配料表的社区用户',
  bio: '每次买零食都会翻到背面看配料和营养成分表，喜欢把看到的标签变化记下来。',
  joinedAt: '2026-11-08',
  location: '浙江杭州',
  uploads: 45,
  notes: 10,
  contributions: 5,
} as const

export const DEMO_MERCHANT_ID = 'shop-liangxin'

export const DEMO_MERCHANT_BUSINESS: MerchantBusiness = {
  nickname: '良心食品小作坊',
  shopName: '良心食品小作坊',
  type: 'prepackaged',
  createdAt: '2026-10-18T09:20:00.000Z',
  address: '浙江省杭州市余杭区良渚街道良运街 18 号 3 幢',
  owner: '林师傅',
  contact: '0571-8866 2188',
  scCode: 'SC10433011001234',
  standardCodes: ['GB 7718—2011', 'GB 7718—2025', 'GB 28050—2011', 'GB 28050—2025'],
  intro: '坚持小批量现做的预包装零食与谷物制品，配料表尽量短，每批产品都先按公开标准自查再公示。',
  promise: '标签信息、配料表与营养成分表由本店逐项填写，公示码与产品版本一一对应；改版会同步重新生成公示码。',
  updatedAt: '2026-12-14T16:40:00.000Z',
}

export type DemoMerchantProductSeed = Omit<MerchantProduct, 'version' | 'updatedAt' | 'public'>

export const DEMO_MERCHANT_PRODUCT_SEEDS: DemoMerchantProductSeed[] = [
  {
    id: 'shop-oat-crisp',
    name: '良心小铺 原味燕麦脆',
    spec: '180g',
    category: '休闲食品',
    basis: { type: '100g' },
    nutrition: {
      energyKcal: 418,
      protein: 9.8,
      fat: 11.5,
      saturatedFat: 2.0,
      transFat: 0,
      carb: 67.5,
      sugar: 7.8,
      fiber: 8.6,
      sodium: 95,
    },
    ingredientsText: '燕麦片、小麦粉、赤藓糖醇、植物油、鸡蛋、食用盐、碳酸氢钠',
    claims: [
      { id: 'fiber.high', text: '高膳食纤维' },
      { id: 'sodium.low', text: '低钠' },
    ],
    allergenDeclared: ['gluten', 'egg'],
    scCode: 'SC10433011001234',
    standardCode: 'GB/T 20980',
    faq: [
      { q: '这款燕麦脆甜味来自哪里？', a: '甜味来自配料表中的赤藓糖醇，没有额外添加白砂糖。' },
      { q: '一次吃多少比较合适？', a: '每 100g 约 418 kcal，建议按小份 30g 左右搭配牛奶或水果。' },
      { q: '开封后怎么保存？', a: '开封后请密封置于阴凉干燥处，尽量在 7 天内食用完。' },
    ],
    note: '门店现做小批量，批次不同口感略有差异。',
  },
  {
    id: 'shop-oat-milk',
    name: '良心小铺 低糖燕麦牛奶',
    spec: '250mL',
    category: '含乳饮料',
    basis: { type: '100ml' },
    nutrition: {
      energyKcal: 48,
      protein: 3.2,
      fat: 1.8,
      saturatedFat: 1.1,
      transFat: 0,
      carb: 6.2,
      sugar: 4.2,
      fiber: 0.6,
      sodium: 42,
    },
    ingredientsText: '生牛乳、燕麦粉、赤藓糖醇、乳清蛋白粉、食品用香精',
    claims: [
      { id: 'sugar.low', text: '低糖' },
      { id: 'no_added', text: '0 添加蔗糖' },
    ],
    allergenDeclared: ['milk', 'gluten'],
    scCode: 'SC10433011001234',
    standardCode: 'GB/T 21732',
    faq: [
      { q: '乳糖不耐受可以喝吗？', a: '配料含生牛乳，乳糖不耐受人群建议先少量尝试或选择其他饮品。' },
      { q: '需要冷藏吗？', a: '未开封可常温存放，开封后请冷藏并在当天饮用。' },
      { q: '适合早餐搭配吗？', a: '每 250mL 约 120 kcal，可搭配全麦面包或鸡蛋作为早餐。' },
    ],
    note: '低温灌装，开封后尽快饮用。',
  },
  {
    id: 'shop-cracker',
    name: '良心小铺 全麦苏打饼干',
    spec: '240g',
    category: '小吃、甜饼',
    basis: { type: '100g' },
    nutrition: {
      energyKcal: 452,
      protein: 8.5,
      fat: 14.6,
      saturatedFat: 6.8,
      transFat: 0,
      carb: 66.5,
      sugar: 2.8,
      fiber: 6.4,
      sodium: 110,
    },
    ingredientsText: '全麦粉、小麦粉、植物油、食用盐、碳酸氢钠、酵母、麦芽粉',
    claims: [
      { id: 'sodium.low', text: '低钠' },
      { id: 'fiber.high', text: '高膳食纤维' },
    ],
    allergenDeclared: ['gluten'],
    scCode: 'SC10433011001234',
    standardCode: 'GB/T 20980',
    faq: [
      { q: '口感偏硬吗？', a: '全麦粉比例较高，口感偏脆硬，适合搭配汤、牛奶或涂抹酱料。' },
      { q: '含糖高吗？', a: '每 100g 标示糖 2.8g，属于较低水平。' },
      { q: '开封后容易受潮吗？', a: '饼干易吸潮，开封后请密封保存，并尽快食用。' },
    ],
    note: '无蔗糖配方，发酵时间比常规苏打饼干更长。',
  },
  {
    id: 'shop-sauce',
    name: '良心小铺 香菇拌饭酱',
    spec: '200g',
    category: '复合调味酱',
    basis: { type: '100g' },
    nutrition: {
      energyKcal: 118,
      protein: 3.2,
      fat: 2.1,
      saturatedFat: 0.5,
      transFat: 0,
      carb: 24,
      sugar: 11.5,
      fiber: 1.4,
      sodium: 148,
    },
    ingredientsText: '香菇、大豆油、酿造酱油、白砂糖、食用盐、洋葱、大蒜、香辛料',
    claims: [
      { id: 'sodium.low', text: '低盐' },
      { id: 'no_added', text: '0 添加防腐剂' },
    ],
    allergenDeclared: ['soy', 'gluten'],
    scCode: 'SC10433011001234',
    standardCode: 'GB 31644',
    faq: [
      { q: '开封后怎么保存？', a: '开封后请冷藏保存，并尽量在 7 天内吃完。' },
      { q: '配料里为什么有糖？', a: '少量白砂糖用于平衡香菇与酱油的咸鲜味，每 100g 糖约 11.5g。' },
      { q: '辣不辣？', a: '不含辣椒，风味来自香菇、酿造酱油与香辛料，整体偏鲜香。' },
    ],
    note: '小锅熬制，固形物含量较高。',
  },
  {
    id: 'shop-cake',
    name: '良心小铺 红枣核桃糕',
    spec: '散装称重',
    category: '小吃、甜饼',
    basis: { type: '100g' },
    nutrition: {
      energyKcal: 386,
      protein: 6.1,
      fat: 12.5,
      saturatedFat: 2.6,
      transFat: 0,
      carb: 63,
      sugar: 32,
      fiber: 3.2,
      sodium: 85,
    },
    ingredientsText: '红枣、核桃仁、白砂糖、小麦粉、鸡蛋、植物油、蜂蜜',
    claims: [{ id: 'sugar.free', text: '无糖' }],
    allergenDeclared: ['gluten', 'egg', 'nut'],
    scCode: 'SC10433011001234',
    standardCode: 'GB/T 20980',
    faq: [
      { q: '糕体为什么偏甜？', a: '主要甜味来自红枣、蜂蜜与白砂糖，每 100g 标示糖 32g。' },
      { q: '坚果过敏能吃吗？', a: '配料含核桃仁，坚果过敏人群不建议食用。' },
      { q: '一块大概多重？', a: '手工切块，每块约 45g，可按块数折算能量与糖。' },
    ],
    note: '手工切块，每块约 45g；正在调整配方降低甜度。',
  },
]

export interface DemoFeedbackEntry {
  id: string
  productId: string
  productName: string
  kind: '提问' | '纠错' | '评价'
  text: string
  at: string
  status: '待回复' | '已回复'
  reply?: string
}

export const DEMO_MERCHANT_FEEDBACK: DemoFeedbackEntry[] = [
  {
    id: 'feedback-demo-1',
    productId: 'shop-oat-crisp',
    productName: '良心小铺 原味燕麦脆',
    kind: '提问',
    text: '燕麦脆里的甜味来自哪里？配料表里的赤藓糖醇算糖吗？',
    at: '2026-12-13T09:18:00.000Z',
    status: '已回复',
    reply: '甜味来自配料表中的赤藓糖醇，不属于 GB 28050 定义的糖；每 100g 标示糖 7.8g。',
  },
  {
    id: 'feedback-demo-2',
    productId: 'shop-oat-milk',
    productName: '良心小铺 低糖燕麦牛奶',
    kind: '纠错',
    text: '包装正面写着“0 添加蔗糖”，但背面营养表糖 4.2g/100mL，想确认这样标示是否一致。',
    at: '2026-12-13T14:42:00.000Z',
    status: '待回复',
  },
  {
    id: 'feedback-demo-3',
    productId: 'shop-cracker',
    productName: '良心小铺 全麦苏打饼干',
    kind: '评价',
    text: '全麦口感很扎实，低钠这点很适合家里老人，希望继续保持配料表简洁。',
    at: '2026-12-12T20:05:00.000Z',
    status: '已回复',
    reply: '谢谢反馈，我们会保持全麦粉比例与低钠配方，并把每批标签自查结果同步公示。',
  },
  {
    id: 'feedback-demo-4',
    productId: 'shop-sauce',
    productName: '良心小铺 香菇拌饭酱',
    kind: '纠错',
    text: '“0 添加防腐剂”这个说法在新版标准里是不是不能用？建议改成更明确的表述。',
    at: '2026-12-12T11:30:00.000Z',
    status: '待回复',
  },
  {
    id: 'feedback-demo-5',
    productId: 'shop-cake',
    productName: '良心小铺 红枣核桃糕',
    kind: '纠错',
    text: '标签上写“无糖”，但营养表糖 32g/100g，希望核对一下是不是标错了。',
    at: '2026-12-11T16:22:00.000Z',
    status: '待回复',
  },
  {
    id: 'feedback-demo-6',
    productId: 'shop-oat-crisp',
    productName: '良心小铺 原味燕麦脆',
    kind: '评价',
    text: '扫码能看到配料表全文和自查结论，买给孩子吃之前心里更有数。',
    at: '2026-12-10T18:50:00.000Z',
    status: '已回复',
    reply: '感谢认可，公示页会随每次改版重新生成，欢迎随时扫码核对。',
  },
]

export const DEMO_COMMUNITY_NOTES: Note[] = [
  {
    id: 'shared-note-01',
    productId: 'arch-31',
    productName: 'FUJIYA 不二家 棒棒糖（蜜桃味+葡萄味+哈密瓜味+香橙味）',
    tags: ['与上次一致', '买后核对无误'],
    at: '2026-12-14T11:20:00.000Z',
    author: '我爱吃吃',
  },
  {
    id: 'shared-note-02',
    productId: 'arch-34',
    productName: '卫龙 魔芋爽（香辣味）',
    tags: ['配料有变化'],
    at: '2026-12-13T19:05:00.000Z',
    author: '我爱吃吃',
  },
  {
    id: 'shared-note-03',
    productId: 'arch-43',
    productName: '可口可乐 汽水',
    tags: ['营养表有变化', '包装改版'],
    at: '2026-12-12T15:40:00.000Z',
    author: '我爱吃吃',
  },
  {
    id: 'shared-note-04',
    productId: 'arch-40',
    productName: '银鹭 桂圆莲子八宝粥',
    tags: ['与上次一致', '买后核对无误'],
    at: '2026-12-11T08:15:00.000Z',
    author: '我爱吃吃',
  },
  {
    id: 'shared-note-05',
    productId: 'arch-32',
    productName: '卫龙 风吃海带（经典香辣味，即食调味海带）',
    tags: ['存疑待查'],
    at: '2026-12-10T21:10:00.000Z',
    author: '我爱吃吃',
  },
]
