import { useState } from 'react'
import { FeatureIcon } from './Icons'
import { Mascot } from './Mascot'
import { BUSINESS_TYPES, getBusiness, getProfile, saveProfile, setBusiness, type BusinessType } from '../lib/models'
import { applyDemoMerchant, applyDemoUser } from '../lib/demoSeed'
import { readKV, setNickname, uid, writeKV } from '../lib/store'
import { isOnboardingDone, markOnboardingDone } from '../lib/onboarding'
import { DEMO_MERCHANT_BUSINESS, DEMO_USER } from '../lib/demoData'

/**
 * 强制性的用户端 / 商家端引导：
 * - 用户端：先填昵称（身高体重选填），或明确选择示例用户「我爱吃吃」体验完整记录
 * - 商家端：先登记商家昵称、店铺名称与经营业态，或明确选择示例商家「良心食品小作坊」
 * 未完成前在用户端 / 商家端任意功能页都会弹出，不再提供“跳过注册”的入口。
 */
export function OnboardingGuide({ role, onDone }: { role: 'user' | 'merchant'; onDone?: () => void }) {
  const [done, setDone] = useState(() => isOnboardingDone(role))
  if (done) return null

  const finish = () => {
    setDone(true)
    onDone?.()
  }

  return role === 'user' ? <UserGuide onFinish={finish} /> : <MerchantGuide onFinish={finish} />
}

function UserGuide({ onFinish }: { onFinish: () => void }) {
  const profile = getProfile()
  const currentId = readKV<string>('profile:current', '')
  const current = profile.members.find((m) => m.id === currentId) ?? profile.members[0] ?? null
  const [nick, setNick] = useState('')
  const [height, setHeight] = useState(current?.heightCm ? String(current.heightCm) : '')
  const [weight, setWeight] = useState(current?.weightKg ? String(current.weightKg) : '')
  const [error, setError] = useState('')

  const save = () => {
    const finalNick = nick.trim()
    if (!finalNick) {
      setError('请先填写昵称，再进入用户工作台。')
      return
    }
    const h = Number(height)
    const w = Number(weight)
    const hasH = height.trim() !== ''
    const hasW = weight.trim() !== ''
    if ((hasH && (!Number.isFinite(h) || h < 80 || h > 250)) || (hasW && (!Number.isFinite(w) || w < 15 || w > 300))) {
      setError('身高请填 80–250 cm，体重请填 15–300 kg；也可以留空。')
      return
    }
    setNickname('user', finalNick)
    const nextProfile = { ...profile, nickname: finalNick }
    if (hasH || hasW) {
      const nextMembers = nextProfile.members.length
        ? nextProfile.members.map((m) =>
            m.id === (current?.id ?? nextProfile.members[0].id)
              ? { ...m, heightCm: hasH ? h : m.heightCm, weightKg: hasW ? w : m.weightKg }
              : m,
          )
        : [
            {
              id: uid(),
              label: '我自己',
              age: null,
              sex: null,
              heightCm: hasH ? h : null,
              weightKg: hasW ? w : null,
              activity: 'light' as const,
              allergens: [],
            },
          ]
      nextProfile.members = nextMembers
      if (!currentId && nextMembers[0]) writeKV('profile:current', nextMembers[0].id)
    }
    saveProfile(nextProfile)
    markOnboardingDone('user')
    onFinish()
    window.location.reload()
  }

  const enterDemoUser = () => {
    applyDemoUser()
    markOnboardingDone('user')
    onFinish()
    window.location.reload()
  }

  return (
    <div className="guide-mask guide-mask--onboarding" role="dialog" aria-modal="true" aria-label="首次使用引导">
      <div className="guide-card stack stack--sm">
        <div className="guide-card__top">
          <div className="guide-card__mascot" aria-hidden="true">
            <Mascot pose="wave" size={74} />
          </div>
          <div className="stack stack--sm">
            <span className="tag tag--moss">进入用户工作台前 · 先填昵称</span>
            <h2 className="guide-card__title">先认识一下，填个昵称就能开始</h2>
            <p className="muted">进入用户工作台前需要先填写昵称；身高体重选填，只用来算参考区间，之后也能在身体档案里补。</p>
          </div>
        </div>

        <div className="guide-form">
          <label className="field" htmlFor="guide-user-nick">
            <span className="field__label">怎么称呼你（必填）</span>
            <input
              id="guide-user-nick"
              className="input"
              value={nick}
              maxLength={16}
              onChange={(e) => {
                setNick(e.target.value)
                if (error) setError('')
              }}
              placeholder="输入你的昵称，例如：小禾"
              autoFocus
            />
            <span className="field__hint">昵称会显示在你的记录里；想先看完整示例，可以点下方「以示例用户进入查看」。</span>
          </label>
          <div className="guide-form__grid">
            <label className="field" htmlFor="guide-user-height">
              <span className="field__label">身高（cm，选填）</span>
              <input
                id="guide-user-height"
                className="input"
                type="number"
                inputMode="decimal"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                placeholder="例：165"
              />
            </label>
            <label className="field" htmlFor="guide-user-weight">
              <span className="field__label">体重（kg，选填）</span>
              <input
                id="guide-user-weight"
                className="input"
                type="number"
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="例：55"
              />
            </label>
          </div>
        </div>

        {error ? (
          <p className="field__hint" role="alert" style={{ color: 'var(--ochre)' }}>
            {error}
          </p>
        ) : null}

        <div className="guide-sample">
          <div className="guide-sample__text">
            <strong>想先看完整的使用记录？</strong>
            <span className="tiny">
              示例用户「{DEMO_USER.nickname}」已准备好 7 天饮食日记、体重记录、核验历史、收藏、购物清单、10 条口语化商品笔记与纠错贡献，可直接进入查看。
            </span>
          </div>
          <button type="button" className="btn btn--soft btn--sm" onClick={enterDemoUser}>
            以示例用户进入查看
          </button>
        </div>

        <div className="guide-card__actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={save}>
            保存昵称并进入
          </button>
        </div>
        <p className="tiny">完成这一步后，在用户端任意功能页都不会重复提示；昵称和身体信息可在「我的」里随时修改。</p>
      </div>
    </div>
  )
}

function MerchantGuide({ onFinish }: { onFinish: () => void }) {
  const existing = getBusiness()
  const [nick, setNick] = useState('')
  const [shopName, setShopName] = useState('')
  const [type, setType] = useState<BusinessType | ''>('')
  const [error, setError] = useState('')

  const save = () => {
    const finalNick = nick.trim()
    const finalShop = shopName.trim()
    if (!finalNick) {
      setError('请先填写商家昵称，再进入商家工作台。')
      return
    }
    if (!finalShop) {
      setError('请填写店铺名称，它会出现在公示页顶部。')
      return
    }
    if (!type) {
      setError('请选择一个经营业态，工作台会按业态整理自查项。')
      return
    }
    setNickname('merchant', finalNick)
    setBusiness({
      nickname: finalNick,
      shopName: finalShop,
      type,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    markOnboardingDone('merchant')
    onFinish()
    window.location.assign('/merchant')
  }

  const enterDemoMerchant = () => {
    applyDemoMerchant()
    markOnboardingDone('merchant')
    onFinish()
    window.location.assign('/merchant')
  }

  return (
    <div className="guide-mask guide-mask--onboarding" role="dialog" aria-modal="true" aria-label="商家首次使用引导">
      <div className="guide-card stack stack--sm">
        <div className="guide-card__top">
          <div className="guide-card__mascot" aria-hidden="true">
            <Mascot pose="sit" size={74} />
          </div>
          <div className="stack stack--sm">
            <span className="tag tag--ochre">进入商家工作台前 · 先完成登记</span>
            <h2 className="guide-card__title">先登记商家信息，再开始标签自查</h2>
            <p className="muted">无论是从首页功能台还是直接打开商家功能页，都需要先填写商家昵称、店铺名称与经营业态；也可以点下方「以示例商家进入查看」。</p>
          </div>
        </div>

        <div className="guide-form">
          <div className="guide-form__grid">
            <label className="field" htmlFor="guide-merchant-nick">
              <span className="field__label">商家昵称（必填）</span>
              <input
                id="guide-merchant-nick"
                className="input"
                value={nick}
                maxLength={20}
                onChange={(e) => {
                  setNick(e.target.value)
                  if (error) setError('')
                }}
                placeholder="例如：林师傅"
                autoFocus
              />
            </label>
            <label className="field" htmlFor="guide-merchant-shop">
              <span className="field__label">店铺名称（必填）</span>
              <input
                id="guide-merchant-shop"
                className="input"
                value={shopName}
                maxLength={24}
                onChange={(e) => {
                  setShopName(e.target.value)
                  if (error) setError('')
                }}
                placeholder="例如：良食小铺"
              />
            </label>
          </div>
          <label className="field" htmlFor="guide-merchant-type">
            <span className="field__label">经营业态（必填）</span>
            <select
              id="guide-merchant-type"
              className="input"
              value={type}
              onChange={(e) => {
                setType(e.target.value as BusinessType | '')
                if (error) setError('')
              }}
            >
              <option value="">请选择一个经营业态</option>
              {BUSINESS_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.desc}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error ? (
          <p className="field__hint" role="alert" style={{ color: 'var(--ochre)' }}>
            {error}
          </p>
        ) : null}

        <div className="guide-sample">
          <div className="guide-sample__text">
            <strong>想先看完整的自查记录？</strong>
            <span className="tiny">
              示例商家「{DEMO_MERCHANT_BUSINESS.shopName}」已准备好 5 件产品、版本记录、公示码、声称留痕、文案草稿与消费者反馈，可直接进入查看。
            </span>
          </div>
          <button type="button" className="btn btn--soft btn--sm" onClick={enterDemoMerchant}>
            以示例商家进入查看
          </button>
        </div>

        <div className="guide-card__actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={save}>
            <FeatureIcon name="shop" size={16} />
            保存登记并进入
          </button>
        </div>
        <p className="tiny">
          完成这一步后，商家端各功能页不再重复提示；选择示例商家会载入「{DEMO_MERCHANT_BUSINESS.shopName}」的完整演示工作台。
        </p>
      </div>
    </div>
  )
}
