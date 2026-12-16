import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { foodReference, challenges, ingredients } from '../src/lib/seed'
import { cleanupLegacyDemoSeed } from '../src/lib/demoSeed'

const PREFIX = 'food-verified:'
const SEED_FLAG = `${PREFIX}demo:seed:v12`

class MemoryStorage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  key(i: number) {
    return Array.from(this.map.keys())[i] ?? null
  }
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v))
  }
  removeItem(k: string) {
    this.map.delete(k)
  }
  clear() {
    this.map.clear()
  }
}

const storage = new MemoryStorage()
const g = globalThis as unknown as { window?: unknown; localStorage?: unknown; CustomEvent?: unknown }
const originalWindow = g.window
const originalStorage = g.localStorage
const originalCustomEvent = g.CustomEvent

if (typeof g.CustomEvent === 'undefined') {
  class FakeCustomEvent {
    type: string
    detail?: unknown
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type
      this.detail = init?.detail
    }
  }
  g.CustomEvent = FakeCustomEvent
}
g.window = { dispatchEvent: () => true }
g.localStorage = storage

afterAll(() => {
  g.window = originalWindow
  g.localStorage = originalStorage
  g.CustomEvent = originalCustomEvent
})

function setKV(key: string, value: unknown) {
  storage.setItem(PREFIX + key, JSON.stringify(value))
}

function getKV<T>(key: string): T | null {
  const raw = storage.getItem(PREFIX + key)
  return raw === null ? null : (JSON.parse(raw) as T)
}

function hasKey(key: string) {
  return storage.getItem(PREFIX + key) !== null
}

function foodItem(name: string, grams: number) {
  const ref = foodReference.find((f) => f.name === name) ?? foodReference[0]
  const kcal = ref ? Math.round(ref.energyKcal * (grams / 100)) : 0
  return { name: ref ? ref.name : name, grams, kcal }
}

beforeEach(() => {
  storage.clear()
})

describe('清理旧版本自动写入的演示数据', () => {
  it('普通用户与普通商家：只移除示例痕迹，保留自己新增的数据', () => {
    storage.setItem(SEED_FLAG, '1')
    storage.setItem(`${PREFIX}demo:community-notes`, '[]')
    storage.setItem(`${PREFIX}demo:shared-shop`, '{}')
    setKV('profile', {
      nickname: '小禾',
      members: [
        {
          id: 'me-demo',
          label: '我自己',
          age: 26,
          sex: 'female',
          heightCm: 170,
          weightKg: 60,
          activity: 'light',
          allergens: ['milk'],
        },
        { id: 'family-demo', label: '家人 A', age: 58, sex: 'male', heightCm: 172, weightKg: 68, activity: 'light', allergens: ['milk'] },
        { id: 'member-own', label: '妈妈', age: 55, sex: 'female', heightCm: 160, weightKg: 52, activity: 'light', allergens: [] },
      ],
    })
    setKV('profile:extra', { 'me-demo': { waistCm: 68 }, 'family-demo': { waistCm: 88 }, 'member-own': { waistCm: 70 } })
    setKV('profile:current', 'me-demo')
    setKV('identity:user', { visitorId: 'demo-user-ichichi', nickname: '小禾', createdAt: '2026-11-08T08:00:00.000Z' })
    setKV('history', [{ id: 'arch-02', name: '示例历史' }, { id: 'arch-01-v1', name: '旧示例历史' }, { id: 'own-1', name: '我自己的核验' }])
    setKV('notes', [{ id: 'note-mine-1', productId: 'arch-01', productName: 'A', tags: [] }, { id: 'own-note', productId: 'arch-01', productName: 'A', tags: [] }])
    setKV('contributions', [{ id: 'contrib-demo-1' }, { id: 'own-contrib' }])
    setKV('favorites', ['arch-34', 'arch-99'])
    setKV('lists', [{ id: 'list-weekly-demo', name: '本周采购', items: [] }, { id: 'list-own', name: '我的清单', items: [] }])
    setKV('quiz', [{ id: 'quiz-demo-1' }, { id: 'quiz-own' }])
    setKV('goals', challenges.map((c) => ({ goalId: c.id, startedAt: '2026-12-09', days: [] })))
    setKV('mascot:chat:user', [{ id: 'chat-demo-u1' }, { id: 'chat-own' }])
    setKV('ai:hub:user', [{ id: 'aihub-demo-u1' }, { id: 'aihub-own' }])
    setKV('progress:labelViews', 26)
    setKV('progress:shareCards', 3)
    setKV('recent:ingredients', [ingredients[0].name, '我的常用词'])
    const demoMeals = [
      {
        slot: '早餐',
        items: [
          ...['燕麦片', '纯牛奶（代表值，全脂）', '鸡蛋（代表值）'].map((name, i) => foodItem(name, [50, 200, 50][i])),
        ],
      },
      {
        slot: '午餐',
        items: ['米饭（蒸，代表值）', '鸡胸脯肉', '菠菜（鲜）[赤根菜]'].map((name, i) => foodItem(name, [180, 120, 150][i])),
      },
      {
        slot: '晚餐',
        items: ['豆腐（代表值）', '番茄[西红柿]', '面条（生，代表值）'].map((name, i) => foodItem(name, [150, 150, 80][i])),
      },
      { slot: '加餐', items: [foodItem('苹果（代表值）', 150)] },
    ]
    setKV('diary:2026-12-14', { date: '2026-12-14', meals: demoMeals })
    setKV('diary:2026-12-10', { date: '2026-12-10', meals: [{ slot: '早餐', items: [{ name: '我的早餐', grams: 100, kcal: 200 }] }] })
    setKV('diary:dates', ['2026-12-14', '2026-12-10'])
    setKV('intake:2026-12-14', { date: '2026-12-14', waterMl: 1650, fruitG: 260, vegG: 420, saltG: 5.2, oilG: 24 })
    setKV('intake:2026-12-10', { date: '2026-12-10', waterMl: 900, fruitG: 100, vegG: 200, saltG: 4, oilG: 20 })
    setKV('intake:dates', ['2026-12-14', '2026-12-10'])
    setKV('weight:records', [
      { id: 'wt-demo-1', memberId: 'me-demo', date: '2026-12-14', weightKg: 57.2, waistCm: 70.5 },
      { id: 'wt-own', memberId: 'member-own', date: '2026-12-14', weightKg: 52.4, waistCm: 70 },
    ])

    setKV('merchant:business', { nickname: '小禾店主', shopName: '小禾烘焙', type: 'bakery' })
    setKV('identity:merchant', { visitorId: 'demo-merchant-liangxin', nickname: '小禾店主', createdAt: '2026-11-08T08:00:00.000Z' })
    setKV('merchant:products', [{ id: 'shop-oat-crisp', name: '示例产品' }, { id: 'p-own', name: '我的面包' }])
    setKV('merchant:versions', [
      { id: 'demo-ver-shop-oat-crisp-3', productId: 'shop-oat-crisp' },
      { id: 'ver-own', productId: 'p-own' },
    ])
    setKV('merchant:claim-keeps', [{ id: 'keep-demo-1' }, { id: 'keep-own' }])
    setKV('merchant:studio-drafts', [{ id: 'studio-demo-1' }, { id: 'studio-own' }])
    setKV('merchant:feedback', [{ id: 'feedback-demo-1' }, { id: 'fb-own' }])
    setKV('mascot:chat:merchant', [{ id: 'chat-demo-m1' }, { id: 'chat-m-own' }])
    setKV('merchant:nrv:shop-oat-crisp', { energy: '5' })
    setKV('merchant:draft', { id: 'shop-sesame-ball-draft', name: '示例草稿' })

    cleanupLegacyDemoSeed()

    const profile = getKV<{ nickname: string; members: { id: string; heightCm: number | null; allergens: string[] }[] }>('profile')
    expect(profile?.nickname).toBe('小禾')
    expect(profile?.members.map((m) => m.id)).toEqual(['member-self', 'member-own'])
    expect(profile?.members[0].heightCm).toBe(170)
    expect(profile?.members[0].allergens).toEqual([])
    expect(getKV('profile:current')).toBe('member-self')
    expect(Object.keys(getKV<Record<string, unknown>>('profile:extra') ?? {})).toEqual(['member-own'])
    expect(getKV<{ id: string }[]>('history')?.map((h) => h.id)).toEqual(['own-1'])
    expect(getKV<{ id: string }[]>('notes')?.map((n) => n.id)).toEqual(['own-note'])
    expect(getKV<{ id: string }[]>('contributions')?.map((c) => c.id)).toEqual(['own-contrib'])
    expect(getKV<string[]>('favorites')).toEqual(['arch-99'])
    expect(getKV<{ id: string }[]>('lists')?.map((l) => l.id)).toEqual(['list-own'])
    expect(getKV<{ id: string }[]>('quiz')?.map((q) => q.id)).toEqual(['quiz-own'])
    expect(hasKey('goals')).toBe(false)
    expect(getKV<{ id: string }[]>('mascot:chat:user')?.map((m) => m.id)).toEqual(['chat-own'])
    expect(getKV<{ id: string }[]>('ai:hub:user')?.map((m) => m.id)).toEqual(['aihub-own'])
    expect(getKV<number>('progress:labelViews')).toBe(2)
    expect(getKV<number>('progress:shareCards')).toBe(1)
    expect(getKV<string[]>('recent:ingredients')).toEqual(['我的常用词'])
    expect(hasKey('diary:2026-12-14')).toBe(false)
    expect(getKV<string[]>('diary:dates')).toEqual(['2026-12-10'])
    expect(hasKey('intake:2026-12-14')).toBe(false)
    expect(getKV<string[]>('intake:dates')).toEqual(['2026-12-10'])
    expect(getKV<{ id: string }[]>('weight:records')?.map((r) => r.id)).toEqual(['wt-own'])
    expect(getKV<{ shopName: string }>('merchant:business')?.shopName).toBe('小禾烘焙')
    expect(getKV<{ id: string }[]>('merchant:products')?.map((p) => p.id)).toEqual(['p-own'])
    expect(getKV<{ id: string }[]>('merchant:versions')?.map((v) => v.id)).toEqual(['ver-own'])
    expect(getKV<{ id: string }[]>('merchant:claim-keeps')?.map((k) => k.id)).toEqual(['keep-own'])
    expect(getKV<{ id: string }[]>('merchant:studio-drafts')?.map((d) => d.id)).toEqual(['studio-own'])
    expect(getKV<{ id: string }[]>('merchant:feedback')?.map((f) => f.id)).toEqual(['fb-own'])
    expect(getKV<{ id: string }[]>('mascot:chat:merchant')?.map((m) => m.id)).toEqual(['chat-m-own'])
    expect(hasKey('merchant:nrv:shop-oat-crisp')).toBe(false)
    expect(hasKey('merchant:draft')).toBe(false)
    expect(hasKey('demo:community-notes')).toBe(false)
    expect(hasKey('demo:shared-shop')).toBe(false)
    expect(storage.getItem(SEED_FLAG)).toBeNull()
  })

  it('当时明确选择示例用户的老用户：保留示例数据并打上标记', () => {
    storage.setItem(SEED_FLAG, '1')
    setKV('onboarding:user:v2', true)
    setKV('profile', {
      nickname: '我爱吃吃',
      members: [{ id: 'me-demo', label: '我自己', age: 26, sex: 'female', heightCm: 165, weightKg: 55, activity: 'light', allergens: ['milk'] }],
    })
    setKV('notes', [{ id: 'note-mine-1', productId: 'arch-01', productName: 'A', tags: [] }])
    setKV('favorites', ['arch-34', 'arch-43'])

    cleanupLegacyDemoSeed()

    expect(storage.getItem(`${PREFIX}demo:explicit:user`)).toBe('1')
    expect(getKV<{ members: { id: string }[] }>('profile')?.members[0].id).toBe('me-demo')
    expect(getKV<{ id: string }[]>('notes')).toHaveLength(1)
    expect(getKV<string[]>('favorites')).toHaveLength(2)
    expect(storage.getItem(SEED_FLAG)).toBeNull()
  })

  it('新访客没有旧种子标记时不写入任何数据', () => {
    cleanupLegacyDemoSeed()
    expect(storage.length).toBe(0)
  })
})
