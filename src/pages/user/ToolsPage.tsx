import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../../styles/u1.css'
import '../../styles/u2.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { Card, Disclaimer, Field, Notice, PageHead, SourceBadge, useCopy } from '../../components/ui'
import { detectAllergens, fmtNum, NUTRIENT_LABEL, NUTRIENT_UNIT, NRV } from '../../lib/engine'
import { allergenClasses, foodReference, foodReferenceLicense, foodReferenceSource } from '../../lib/seed'

type ToolId = 'unit' | 'allergen' | 'portion' | 'nrv' | 'energy'

const TOOLS: { id: ToolId; title: string; hint: string; icon: 'calculator' | 'molecule' | 'compare' | 'ring' | 'chart' }[] = [
  { id: 'unit', title: '单价比较', hint: '按每 100 g / 100 mL 比价格', icon: 'calculator' },
  { id: 'allergen', title: '过敏原速查', hint: '粘贴配料表，看八类致敏物质', icon: 'molecule' },
  { id: 'portion', title: '份量换算', hint: '把每份折算成每 100 g(mL)', icon: 'compare' },
  { id: 'nrv', title: 'NRV% 计算', hint: '按 GB 28050 附录 A 算比例', icon: 'ring' },
  { id: 'energy', title: '能量换算', hint: 'kJ 与 kcal 双向互转', icon: 'chart' },
]

const TOOL_IDS: ToolId[] = ['unit', 'allergen', 'portion', 'nrv', 'energy']

function isToolId(v: string | null): v is ToolId {
  return v !== null && (TOOL_IDS as string[]).includes(v)
}

const NRV_KEYS = ['energy', 'protein', 'fat', 'saturatedFat', 'carb', 'fiber', 'sodium'] as const

/** 单价比较 */
function UnitTool() {
  const [aName, setAName] = useState('')
  const [aPrice, setAPrice] = useState('')
  const [aNet, setANet] = useState('')
  const [bName, setBName] = useState('')
  const [bPrice, setBPrice] = useState('')
  const [bNet, setBNet] = useState('')

  const calc = (price: string, net: string) => {
    const p = Number(price)
    const n = Number(net)
    if (!p || !n) return null
    return (p / n) * 100
  }

  const a = calc(aPrice, aNet)
  const b = calc(bPrice, bNet)
  const delta = a !== null && b !== null ? ((a - b) / b) * 100 : null

  return (
    <div className="stack">
      <div className="u2-form">
        <Field label="商品 A 名称" htmlFor="u-a-name">
          <input id="u-a-name" className="input" value={aName} placeholder="如：酸奶 200 g" onChange={(e) => setAName(e.target.value)} />
        </Field>
        <Field label="A 价格（元）" htmlFor="u-a-price">
          <input id="u-a-price" className="input" type="number" min="0" step="0.1" inputMode="decimal" value={aPrice} onChange={(e) => setAPrice(e.target.value)} />
        </Field>
        <Field label="A 净含量（g 或 mL）" htmlFor="u-a-net">
          <input id="u-a-net" className="input" type="number" min="0" step="1" inputMode="decimal" value={aNet} onChange={(e) => setANet(e.target.value)} />
        </Field>
        <Field label="商品 B 名称" htmlFor="u-b-name">
          <input id="u-b-name" className="input" value={bName} placeholder="如：酸奶 100 g" onChange={(e) => setBName(e.target.value)} />
        </Field>
        <Field label="B 价格（元）" htmlFor="u-b-price">
          <input id="u-b-price" className="input" type="number" min="0" step="0.1" inputMode="decimal" value={bPrice} onChange={(e) => setBPrice(e.target.value)} />
        </Field>
        <Field label="B 净含量（g 或 mL）" htmlFor="u-b-net">
          <input id="u-b-net" className="input" type="number" min="0" step="1" inputMode="decimal" value={bNet} onChange={(e) => setBNet(e.target.value)} />
        </Field>
      </div>

      <div className="u2-out stack stack--sm">
        {a === null && b === null ? (
          <p className="muted">两边都填上价格和净含量，就能比出每 100 g(mL) 的单价。</p>
        ) : (
          <>
            <div className="u2-kv">
              <span className="u2-kv__k">{aName.trim() || '商品 A'}</span>
              <span className="u2-kv__v">{a === null ? '待填' : `${fmtNum(a, 2)} 元 / 100 g(mL)`}</span>
            </div>
            <div className="u2-kv">
              <span className="u2-kv__k">{bName.trim() || '商品 B'}</span>
              <span className="u2-kv__v">{b === null ? '待填' : `${fmtNum(b, 2)} 元 / 100 g(mL)`}</span>
            </div>
            {delta !== null ? (
              <p className="tiny">
                {Math.abs(delta) < 0.5
                  ? '两件折合单价基本一样。'
                  : `${delta < 0 ? 'A' : 'B'} 每 100 g(mL) 便宜 ${Math.abs(delta).toFixed(1)}%。这只看价格，不看配料与营养。`}
              </p>
            ) : null}
          </>
        )}
        <p className="u2-formula">每 100 g(mL) 单价 = 价格 ÷ 净含量 × 100</p>
        <p className="tiny">按每 100 g(mL) 做单价换算；促销装、多件装请按实际净含量填。</p>
      </div>
    </div>
  )
}

/** 过敏原速查 */
function AllergenTool() {
  const [text, setText] = useState('')
  const hits = useMemo(() => detectAllergens(text), [text])

  return (
    <div className="stack">
      <Field label="粘贴配料表" htmlFor="u-ing" hint="顿号分隔，括号里的内容也一并粘上">
        <textarea
          id="u-ing"
          className="textarea"
          value={text}
          placeholder="如：小麦粉、白砂糖、植物油（棕榈油）、鸡蛋、食用盐、卵磷脂"
          onChange={(e) => setText(e.target.value)}
        />
      </Field>

      <div className="u2-out stack stack--sm">
        {!text.trim() ? (
          <p className="muted">粘上配料表后，这里会列出匹配到的致敏物质。</p>
        ) : hits.length ? (
          <>
            <p className="tiny">匹配到 {hits.length} 类，命中原文如下：</p>
            {hits.map((h) => (
              <div key={`${h.classId}-${h.term}`} className="u2-kv">
                <span className="u2-kv__k">
                  {h.className}
                  {h.confidence === 'check' ? '（需核对来源）' : ''}
                </span>
                <span className="u2-kv__v">{h.term}</span>
              </div>
            ))}
            {hits.some((h) => h.confidence === 'check') ? (
              <p className="tiny">带“需核对来源”的词（如卵磷脂、淀粉）要看厂家是否注明来源，不能直接算作含该致敏物质。</p>
            ) : null}
          </>
        ) : (
          <p className="muted">这段文字里没有匹配到八类致敏物质。未匹配不等于不含，包装上没写的内容这里也看不到。</p>
        )}
      </div>

      <details className="u1-details">
        <summary>看八类致敏物质与常见写法</summary>
        <div className="u1-details__body stack stack--sm">
          {allergenClasses.map((c) => (
            <div key={c.id}>
              <strong>{c.name}</strong>
              <p className="tiny">{c.examples.join('、')}</p>
              {c.hidden.length ? <p className="tiny">需核对来源：{c.hidden.map((h) => h.term).join('、')}</p> : null}
            </div>
          ))}
          <p className="tiny">匹配只在配料表文本内进行，不从商品名推断。</p>
        </div>
      </details>
    </div>
  )
}

/** 份量换算 */
function PortionTool() {
  const [value, setValue] = useState('')
  const [size, setSize] = useState('')
  const [picked, setPicked] = useState('')

  const v = Number(value)
  const s = Number(size)
  const per100 = v && s ? (v / s) * 100 : null
  const ref = foodReference.find((f) => f.id === picked)

  return (
    <div className="stack">
      <div className="u2-form">
        <Field label="标示值（每份）" htmlFor="u-portion-v">
          <input id="u-portion-v" className="input" type="number" min="0" step="0.1" inputMode="decimal" value={value} placeholder="如 0.9" onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field label="每份的量（g 或 mL）" htmlFor="u-portion-s">
          <input id="u-portion-s" className="input" type="number" min="0" step="0.1" inputMode="decimal" value={size} placeholder="如 250" onChange={(e) => setSize(e.target.value)} />
        </Field>
        <Field label="对照食物（可选）" htmlFor="u-portion-ref" hint="来自食物参考库">
          <select id="u-portion-ref" className="select" value={picked} onChange={(e) => setPicked(e.target.value)}>
            <option value="">不对照</option>
            {foodReference.slice(0, 30).map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="u2-out stack stack--sm">
        <div className="u2-kv">
          <span className="u2-kv__k">折算到每 100 g(mL)</span>
          <span className="u2-kv__v">{per100 === null ? '待填' : fmtNum(per100, 2)}</span>
        </div>
        {ref && per100 !== null ? (
          <div className="u2-kv">
            <span className="u2-kv__k">
              {ref.name} <SourceBadge kind="ref" />
            </span>
            <span className="u2-kv__v">
              {fmtNum(ref.energyKcal, 0)} kcal / {ref.basis}
            </span>
          </div>
        ) : null}
        <p className="u2-formula">每 100 g(mL) = 每份标示值 ÷ 每份的量 × 100</p>
        <p className="tiny">按份标示时，营养类声称仍须同时满足每 100 g(mL) 的条件。</p>
      </div>
    </div>
  )
}

/** NRV% 计算 */
function NrvTool() {
  const [key, setKey] = useState<(typeof NRV_KEYS)[number]>('protein')
  const [value, setValue] = useState('')

  const nrv = NRV[key]
  const v = Number(value)
  const pct = nrv && v ? (v / nrv) * 100 : null

  return (
    <div className="stack">
      <div className="u2-form">
        <Field label="营养素" htmlFor="u-nrv-k">
          <select id="u-nrv-k" className="select" value={key} onChange={(e) => setKey(e.target.value as (typeof NRV_KEYS)[number])}>
            {NRV_KEYS.map((k) => (
              <option key={k} value={k}>
                {NUTRIENT_LABEL[k]}（{NUTRIENT_UNIT[k]}）
              </option>
            ))}
          </select>
        </Field>
        <Field label={`标示值（${NUTRIENT_UNIT[key]} / 100 g(mL)）`} htmlFor="u-nrv-v">
          <input id="u-nrv-v" className="input" type="number" min="0" step="0.1" inputMode="decimal" value={value} placeholder="如 3.2" onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>

      <div className="u2-out stack stack--sm">
        <div className="u2-kv">
          <span className="u2-kv__k">NRV 参考值</span>
          <span className="u2-kv__v">
            {nrv} {NUTRIENT_UNIT[key]}
          </span>
        </div>
        <div className="u2-kv">
          <span className="u2-kv__k">NRV%</span>
          <span className="u2-kv__v">{pct === null ? '待填' : `${pct.toFixed(0)}%`}</span>
        </div>
        <p className="u2-formula">NRV% = 标示值 ÷ NRV 参考值 × 100%（GB 28050 附录 A）</p>
        <p className="tiny">NRV% 是营养素参考值比例，方便对照每日摄入参考。</p>
      </div>
    </div>
  )
}

/** 能量换算 */
function EnergyTool() {
  const [kj, setKj] = useState('')
  const [kcal, setKcal] = useState('')

  const onKj = (raw: string) => {
    setKj(raw)
    const n = Number(raw)
    if (raw.trim() === '' || !Number.isFinite(n) || n < 0) {
      setKcal('')
      return
    }
    setKcal((n / 4.184).toFixed(1))
  }

  const onKcal = (raw: string) => {
    setKcal(raw)
    const n = Number(raw)
    if (raw.trim() === '' || !Number.isFinite(n) || n < 0) {
      setKj('')
      return
    }
    setKj((n * 4.184).toFixed(1))
  }

  return (
    <div className="stack">
      <div className="u2-form">
        <Field label="千焦（kJ）" htmlFor="u-en-kj">
          <input
            id="u-en-kj"
            className="input num"
            type="number"
            min="0"
            step="1"
            inputMode="decimal"
            value={kj}
            placeholder="如 1500"
            onChange={(e) => onKj(e.target.value)}
          />
        </Field>
        <Field label="千卡（kcal）" htmlFor="u-en-kcal">
          <input
            id="u-en-kcal"
            className="input num"
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={kcal}
            placeholder="如 358.5"
            onChange={(e) => onKcal(e.target.value)}
          />
        </Field>
      </div>

      <div className="u2-out stack stack--sm">
        <div className="u2-kv">
          <span className="u2-kv__k">千焦</span>
          <span className="u2-kv__v">{kj.trim() === '' ? '待填' : `${kj} kJ`}</span>
        </div>
        <div className="u2-kv">
          <span className="u2-kv__k">千卡</span>
          <span className="u2-kv__v">{kcal.trim() === '' ? '待填' : `${kcal} kcal`}</span>
        </div>
        <p className="u2-formula">1 kcal = 4.184 kJ；1 kJ = 0.239 kcal</p>
        <p className="tiny">营养成分表能量常以 kJ 标示，NRV 能量参考值为 8400 kJ / 2000 kcal；两栏任选一栏输入即可同步换算。</p>
      </div>
    </div>
  )
}

export default function ToolsPage() {
  const [params, setParams] = useSearchParams()
  const [active, setActive] = useState<ToolId>(() => {
    const t = params.get('tool')
    return isToolId(t) ? t : 'unit'
  })
  const { copied, copy } = useCopy()

  const title = TOOLS.find((t) => t.id === active)?.title ?? ''

  const selectTool = (id: ToolId) => {
    setActive(id)
    const next = new URLSearchParams(params)
    next.set('tool', id)
    setParams(next, { replace: true })
  }

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="工具台" title="五个小工具" lead="都在本页即时计算，结果用于单位换算与算术对照。" />

      <Card className="card--sunken">
        <div className="u2-band">
          <div className="u2-band__text">
            <p className="muted">
              单价比较、过敏原速查、份量换算、NRV% 计算、能量换算，日常选购与读标签时随手可用。
            </p>
          </div>
          <div className="u2-band__mascot" aria-hidden="true">
            <Mascot pose="write" size={84} />
          </div>
        </div>
      </Card>

      <div className="u2-tools">
        {TOOLS.map((t) => (
          <button key={t.id} type="button" className="u2-tool" aria-pressed={active === t.id} onClick={() => selectTool(t.id)}>
            <FeatureIcon name={t.icon} size={30} />
            <span className="u2-tool__title">{t.title}</span>
            <span className="u2-tool__hint">{t.hint}</span>
          </button>
        ))}
      </div>

      <Card className="stack">
        <div className="row row--between">
          <h2 className="card__title">{title}</h2>
          <button type="button" className="link-btn" onClick={() => copy(window.location.href)}>
            <Icon name="link" size={16} /> {copied ? '已复制' : '复制本页地址'}
          </button>
        </div>
        {active === 'unit' ? <UnitTool /> : null}
        {active === 'allergen' ? <AllergenTool /> : null}
        {active === 'portion' ? <PortionTool /> : null}
        {active === 'nrv' ? <NrvTool /> : null}
        {active === 'energy' ? <EnergyTool /> : null}
      </Card>

      <Card className="card--flat stack stack--sm">
        <p className="tiny">
          食物参考值来源：{foodReferenceSource}。{foodReferenceLicense}
        </p>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn--ghost btn--sm" to="/foods">
            去食物库查数值
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/compare">
            同类对比
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/claims">
            看声称条件
          </Link>
        </div>
        <Notice tone="sand">工具只处理你填入的数值，帮你快速换算与对照。</Notice>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
