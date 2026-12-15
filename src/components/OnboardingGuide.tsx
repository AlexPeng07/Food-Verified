import { useState } from 'react'
import { FeatureIcon } from './Icons'
import { Mascot } from './Mascot'
import { BUSINESS_TYPES, getBusiness, getProfile, saveProfile, setBusiness, type BusinessType } from '../lib/models'
import { readKV, setNickname, uid, writeKV } from '../lib/store'

const USER_KEY = 'onboarding:user:v1'
const MERCHANT_KEY = 'onboarding:merchant:v1'

/**
 * 首次进入用户端 / 商家端的简单引导：
 * - 用户端：昵称（默认访客）+ 可选身体信息（可跳过）
 * - 商家端：商家昵称与店铺名称（默认良心食品小作坊）+ 业态（可跳过）
 */
export function OnboardingGuide({ role }: { role: 'user' | 'merchant' }) {
  const storageKey = role === 'user' ? USER_KEY : MERCHANT_KEY
  const [done, setDone] = useState(() => Boolean(readKV<boolean>(storageKey, false)))
  if (done) return null

  return role === 'user' ? (
    <UserGuide onFinish={() => setDone(true)} storageKey={storageKey} />
  ) : (
    <MerchantGuide onFinish={() => setDone(true)} storageKey={storageKey} />
  )
}

function finishGuide(storageKey: string) {
  try {
    writeKV(storageKey, true)
  } catch {
    /* ignore */
  }
}

function UserGuide({ onFinish, storageKey }: { onFinish: () => void; storageKey: string }) {
  const profile = getProfile()
  const currentId = readKV<string>('profile:current', '')
  const current = profile.members.find((m) => m.id === currentId) ?? profile.members[0] ?? null
  const [nick, setNick] = useState('访客')
  const [height, setHeight] = useState(current?.heightCm ? String(current.heightCm) : '')
  const [weight, setWeight] = useState(current?.weightKg ? String(current.weightKg) : '')
  const [error, setError] = useState('')

  const save = () => {
    const h = Number(height)
    const w = Number(weight)
    const hasH = height.trim() !== ''
    const hasW = weight.trim() !== ''
    if ((hasH && (!Number.isFinite(h) || h < 80 || h > 250)) || (hasW && (!Number.isFinite(w) || w < 15 || w > 300))) {
      setError('身高请填 80–250 cm，体重请填 15–300 kg；也可以留空跳过。')
      return
    }
    const finalNick = nick.trim() || '访客'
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
    finishGuide(storageKey)
    onFinish()
  }

  const skip = () => {
    finishGuide(storageKey)
    onFinish()
  }

  return (
    <div className="guide-mask" role="dialog" aria-modal="true" aria-label="首次使用引导">
      <div className="guide-card stack stack--sm">
        <div className="guide-card__top">
          <div className="guide-card__mascot" aria-hidden="true">
            <Mascot pose="wave" size={74} />
          </div>
          <div className="stack stack--sm">
            <span className="tag tag--moss">欢迎来到食安有据</span>
            <h2 className="guide-card__title">先认识一下，30 秒就能开始</h2>
            <p className="muted">昵称会显示在本机记录里，身体信息只用来算参考区间，可以跳过，之后也能在身体档案里补。</p>
          </div>
        </div>

        <div className="guide-form">
          <label className="field" htmlFor="guide-user-nick">
            <span className="field__label">怎么称呼你</span>
            <input
              id="guide-user-nick"
              className="input"
              value={nick}
              maxLength={16}
              onChange={(e) => setNick(e.target.value)}
              placeholder="访客"
            />
            <span className="field__hint">默认填「访客」，也可以换成自己的昵称。</span>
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

        <div className="guide-card__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={skip}>
            跳过，先逛逛
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={save}>
            保存并进入
          </button>
        </div>
        <p className="tiny">当前浏览器已准备一组演示记录（饮食日记、核验历史、收藏等），可直接查看完整功能。</p>
      </div>
    </div>
  )
}

function MerchantGuide({ onFinish, storageKey }: { onFinish: () => void; storageKey: string }) {
  const existing = getBusiness()
  const [nick, setNick] = useState(existing?.nickname || '良心食品小作坊')
  const [shopName, setShopName] = useState(existing?.shopName || '良心食品小作坊')
  const [type, setType] = useState<BusinessType>(existing?.type || 'prepackaged')

  const save = () => {
    const finalNick = nick.trim() || '良心食品小作坊'
    const finalShop = shopName.trim() || finalNick
    setNickname('merchant', finalNick)
    setBusiness({
      nickname: finalNick,
      shopName: finalShop,
      type,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      address: existing?.address,
      owner: existing?.owner,
      contact: existing?.contact,
      scCode: existing?.scCode,
      standardCodes: existing?.standardCodes,
      intro: existing?.intro,
      promise: existing?.promise,
      updatedAt: new Date().toISOString(),
    })
    finishGuide(storageKey)
    onFinish()
  }

  const skip = () => {
    finishGuide(storageKey)
    onFinish()
  }

  return (
    <div className="guide-mask" role="dialog" aria-modal="true" aria-label="商家首次使用引导">
      <div className="guide-card stack stack--sm">
        <div className="guide-card__top">
          <div className="guide-card__mascot" aria-hidden="true">
            <Mascot pose="sit" size={74} />
          </div>
          <div className="stack stack--sm">
            <span className="tag tag--ochre">商家工作台引导</span>
            <h2 className="guide-card__title">先照一照自己的标签，再决定怎么改</h2>
            <p className="muted">填一个商家昵称就能开始。工作台已经放好演示店铺和 5 件示例产品，可以跳过直接体验三项自查与公示。</p>
          </div>
        </div>

        <div className="guide-form">
          <div className="guide-form__grid">
            <label className="field" htmlFor="guide-merchant-nick">
              <span className="field__label">商家昵称</span>
              <input id="guide-merchant-nick" className="input" value={nick} maxLength={20} onChange={(e) => setNick(e.target.value)} />
            </label>
            <label className="field" htmlFor="guide-merchant-shop">
              <span className="field__label">店铺名称</span>
              <input id="guide-merchant-shop" className="input" value={shopName} maxLength={24} onChange={(e) => setShopName(e.target.value)} />
            </label>
          </div>
          <label className="field" htmlFor="guide-merchant-type">
            <span className="field__label">经营业态</span>
            <select id="guide-merchant-type" className="input" value={type} onChange={(e) => setType(e.target.value as BusinessType)}>
              {BUSINESS_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.desc}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="guide-card__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={skip}>
            跳过，先看工作台
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={save}>
            <FeatureIcon name="shop" size={16} />
            保存并进入
          </button>
        </div>
        <p className="tiny">演示商家「良心食品小作坊」的产品、版本记录、公示码与自查留痕已准备好，保存后会保留这些资料。</p>
      </div>
    </div>
  )
}
