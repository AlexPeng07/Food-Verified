import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '../../styles/m.css'
import { FeatureIcon, Icon, type FeatureIconName } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { Card, Field, Steps } from '../../components/ui'
import { BUSINESS_TYPES, getBusiness, setBusiness, type BusinessType } from '../../lib/models'
import { getIdentity, setNickname } from '../../lib/store'

const TYPE_ICON: Record<BusinessType, FeatureIconName> = {
  prepackaged: 'tag',
  fresh_drink: 'cup',
  bakery: 'bread',
  dining: 'bowl',
  produce: 'leaf',
  canteen: 'tray',
}

/**
 * 商家入驻 `/merchant/onboard` —— 填昵称、店名、选业态（15 §3.9）
 * 无需注册，点击即入；昵称与店名可跳过，默认“小店-XXXX”；不做资质审核。
 */
export default function OnboardPage() {
  const navigate = useNavigate()
  const existing = getBusiness()
  const identity = getIdentity('merchant')
  const [nickname, setNick] = useState(existing?.nickname ?? identity.nickname)
  const [shopName, setShop] = useState(existing?.shopName ?? '')
  const [type, setType] = useState<BusinessType | ''>(existing?.type ?? '')
  const [error, setError] = useState('')

  const submit = () => {
    if (!type) {
      setError('先选一个业态，再进工作台。')
      return
    }
    const finalNick = setNickname('merchant', nickname).nickname
    setBusiness({
      nickname: finalNick,
      shopName: shopName.trim() || finalNick,
      type,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    })
    navigate('/merchant')
  }

  const picked = BUSINESS_TYPES.find((t) => t.id === type)

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <Steps steps={['选业态', '建档', '三项自查', '修正清单', '公示']} current={0} />
        <h1>先说一下你是哪一类</h1>
        <p className="lead">你属于哪一类，决定我们要检查什么。选错了可以随时回来改。</p>
      </header>

      <Card className="stack">
        <div className="grid grid--2">
          <Field label="你的昵称" htmlFor="m-nick" hint="可跳过，只显示在本机，不做身份核验">
            <input id="m-nick" className="input" value={nickname} onChange={(e) => setNick(e.target.value)} />
          </Field>
          <Field label="店名" htmlFor="m-shop" hint="可跳过，留空用默认店名；会出现在公示页顶部">
            <input id="m-shop" className="input" value={shopName} placeholder={identity.nickname} onChange={(e) => setShop(e.target.value)} />
          </Field>
        </div>
      </Card>

      <div className="grid grid--2">
        {BUSINESS_TYPES.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`card card--interactive stack stack--sm${type === t.id ? ' is-picked' : ''}`}
            aria-pressed={type === t.id}
            onClick={() => {
              setType(t.id)
              setError('')
            }}
            style={{ textAlign: 'left', borderColor: type === t.id ? 'var(--moss)' : undefined, background: type === t.id ? 'var(--moss-soft)' : undefined }}
          >
            <div className="row row--between">
              <span className="row" style={{ gap: 8 }}>
                <FeatureIcon name={TYPE_ICON[t.id]} size={32} />
                <strong className="card__title">{t.name}</strong>
              </span>
              {type === t.id ? <span className="tag tag--moss">已选</span> : null}
            </div>
            <p className="card__sub">{t.desc}</p>
            <div className="biz-check">
              <div className="biz-check__col">
                <span className="biz-check__k">会查</span>
                <p className="tiny">{t.applicable.join('、')}</p>
              </div>
              <div className="biz-check__col biz-check__col--off">
                <span className="biz-check__k">不会查</span>
                <p className="tiny">{t.notApplicable.length ? t.notApplicable.join('、') : '没有不适用项'}</p>
              </div>
            </div>
          </button>
        ))}
      </div>

      {picked ? (
        <Card className="card--sunken">
          <div className="mascot-slot">
            <div style={{ flex: 'none', width: 92 }}>
              <Mascot pose="sit" size={92} />
            </div>
            <div className="bubble" style={{ marginBottom: 10 }}>
              {picked.suggest}
            </div>
          </div>
        </Card>
      ) : null}

      {error ? (
        <p className="field__hint" role="alert" style={{ color: 'var(--ochre)' }}>
          {error}
        </p>
      ) : null}

      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={submit} disabled={!type} aria-disabled={!type}>
          {type ? '进入工作台' : '先选一个业态'}
          <Icon name="arrow-right" size={18} />
        </button>
        {existing ? (
          <button type="button" className="btn btn--ghost" onClick={() => navigate('/merchant')}>
            取消
          </button>
        ) : null}
      </div>

      <p className="tiny">不需要账号、密码或资质审核。昵称与店名都可以跳过，数据只保存在这台设备上。</p>
    </div>
  )
}
