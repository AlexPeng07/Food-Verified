import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { Mascot } from '../../components/Mascot'
import { Card, Field, Notice, Segmented, Steps } from '../../components/ui'
import { toast } from '../../components/Toast'
import { claims, faqs } from '../../lib/seed'
import { allergenClasses } from '../../lib/seed'
import { compressImage, getBusiness, getProduct, upsertProduct, type MerchantProduct } from '../../lib/models'
import { readKV, writeKV, uid } from '../../lib/store'
import type { Basis, Nutrition, ProductClaim } from '../../lib/types'

const NUTRIENTS: { key: keyof Nutrition; label: string; unit: string; step: string }[] = [
  { key: 'energyKcal', label: '能量', unit: 'kcal', step: '1' },
  { key: 'protein', label: '蛋白质', unit: 'g', step: '0.1' },
  { key: 'fat', label: '脂肪', unit: 'g', step: '0.1' },
  { key: 'saturatedFat', label: '饱和脂肪', unit: 'g', step: '0.1' },
  { key: 'transFat', label: '反式脂肪', unit: 'g', step: '0.1' },
  { key: 'carb', label: '碳水化合物', unit: 'g', step: '0.1' },
  { key: 'sugar', label: '糖', unit: 'g', step: '0.1' },
  { key: 'fiber', label: '膳食纤维', unit: 'g', step: '0.1' },
  { key: 'sodium', label: '钠', unit: 'mg', step: '1' },
  { key: 'cholesterol', label: '胆固醇', unit: 'mg', step: '1' },
]

const QUICK_CLAIMS = Array.from(new Set(claims.map((c) => c.aliases[0])))
const DRAFT_KEY = 'merchant:draft'

function emptyProduct(): Omit<MerchantProduct, 'version' | 'updatedAt'> {
  return {
    id: uid(),
    name: '',
    spec: '',
    category: '',
    basis: { type: '100g', netContent: null, netUnit: 'g' },
    nutrition: {},
    ingredientsText: '',
    claims: [],
    allergenDeclared: [],
    faq: [],
    scCode: '',
    standardCode: '',
  }
}

/**
 * 建档 `/merchant/products/new` —— 四步表单、自动保存、不强制拍照（15 §3.11）
 */
export default function ProductNewPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const editId = params.get('id')
  const [step, setStep] = useState(0)
  const [claimText, setClaimText] = useState('')
  const [saved, setSaved] = useState('')
  const [photoError, setPhotoError] = useState('')
  const photoRef = useRef<HTMLInputElement | null>(null)

  const [form, setForm] = useState<Omit<MerchantProduct, 'version' | 'updatedAt'>>(() => {
    if (editId) {
      const p = getProduct(editId)
      if (p) return p
    }
    const draft = readKV<Omit<MerchantProduct, 'version' | 'updatedAt'> | null>(DRAFT_KEY, null)
    return draft ?? emptyProduct()
  })

  const photo = form.images?.front ?? ''

  useEffect(() => {
    if (!editId) writeKV(DRAFT_KEY, form)
  }, [form, editId])

  const update = (patch: Partial<Omit<MerchantProduct, 'version' | 'updatedAt'>>) => {
    setForm((prev) => ({ ...prev, ...patch }))
    setSaved('')
  }

  const onPhoto = async (file?: File) => {
    if (!file) return
    try {
      const compressed = await compressImage(file, { maxSide: 1000, quality: 0.75 })
      setForm((prev) => ({ ...prev, images: { ...(prev.images ?? {}), front: compressed.dataUrl } }))
      setSaved('')
      setPhotoError(compressed.warnings.join('；'))
    } catch {
      setPhotoError('这张图片读不了，换一张试试。')
    }
  }

  const setNutrient = (key: keyof Nutrition, raw: string) => {
    const num = raw.trim() === '' ? null : Number(raw)
    update({ nutrition: { ...form.nutrition, [key]: num === null || Number.isNaN(num) ? null : num } })
  }

  const addClaim = (text: string) => {
    const t = text.trim()
    if (!t || form.claims.some((c) => c.text === t)) return
    update({ claims: [...form.claims, { text: t }] })
    setClaimText('')
  }

  const merchantFaq = useMemo(() => faqs.filter((f) => f.audience === 'merchant').slice(0, 8), [])

  const toggleAllergen = (id: string) => {
    update({ allergenDeclared: form.allergenDeclared.includes(id) ? form.allergenDeclared.filter((x) => x !== id) : [...form.allergenDeclared, id] })
  }

  const toggleFaq = (q: string, a: string) => {
    const exists = (form.faq ?? []).some((f) => f.q === q)
    if (exists) update({ faq: (form.faq ?? []).filter((f) => f.q !== q) })
    else if ((form.faq ?? []).length < 3) update({ faq: [...(form.faq ?? []), { q: q.slice(0, 40), a: a.slice(0, 40) }] })
  }

  const save = () => {
    const business = getBusiness()
    const p = upsertProduct({ ...form, name: form.name.trim() || '未命名商品' })
    if (!editId) writeKV(DRAFT_KEY, null)
    setSaved(`已保存为 v${p.version}。${business ? '' : ''}`)
    toast(`已保存产品档案：v${p.version}`)
    if (!editId) navigate(`/merchant/products/new?id=${p.id}`, { replace: true })
  }

  const steps = ['基本信息', '基准与营养', '配料与致敏', '声称与问答']

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <Steps steps={steps} current={step} />
        <h1>{editId ? '编辑产品档案' : '新建产品档案'}</h1>
        <p className="lead">照着标签填。拍照不是必须的；没填的项在自查里会标成缺项。</p>
      </header>

      {saved ? <Notice tone="moss">{saved}</Notice> : null}

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 78 }} aria-hidden="true">
            <Mascot pose="write" size={78} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            拍照只是加速器：可以只拍标签，也可以完全不拍，把字段一项项填进来。
          </div>
        </div>
      </Card>

      <div className="seg" role="tablist" aria-label="建档步骤">
        {steps.map((s, i) => (
          <button key={s} type="button" role="tab" className="seg__item" aria-pressed={step === i} onClick={() => setStep(i)}>
            {i + 1}. {s}
          </button>
        ))}
      </div>

      {step === 0 ? (
        <Card className="stack">
          <h2 className="card__title">基本信息</h2>
          <div className="stack stack--sm">
            <span className="field__label">
              包装标签照片
              <span className="tiny">可选，仅作内部留证</span>
            </span>
            <input
              ref={photoRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              aria-label="选择包装标签照片"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void onPhoto(file)
              }}
            />
            {photo ? (
              <div className="drop drop--filled">
                <img src={photo} alt="包装标签照片" style={{ width: '100%', height: 180, objectFit: 'cover' }} />
                <div className="photo__cap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span>保存于个人空间</span>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      update({ images: form.images ? { ...form.images, front: undefined } : undefined })
                      setPhotoError('')
                    }}
                  >
                    移除
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="drop" style={{ minHeight: 120 }} onClick={() => photoRef.current?.click()}>
                <Icon name="image" size={24} />
                <span className="drop__label">拍一张或选一张</span>
                <span className="tiny">不清楚也没关系，字段照样能手填</span>
              </button>
            )}
            {photoError ? <p className="tiny" style={{ color: 'var(--ochre)' }}>{photoError}</p> : null}
          </div>
          <Field label="产品名称" htmlFor="p-name" hint="照包装写">
            <input id="p-name" className="input" value={form.name} placeholder="如：白桃气泡水" onChange={(e) => update({ name: e.target.value })} />
          </Field>
          <div className="grid grid--2">
            <Field label="规格" htmlFor="p-spec">
              <input id="p-spec" className="input" value={form.spec} placeholder="如：500 mL / 瓶" onChange={(e) => update({ spec: e.target.value })} />
            </Field>
            <Field label="品类" htmlFor="p-cat" hint="影响“脱脂”等只适用特定品类的声称">
              <input id="p-cat" className="input" value={form.category} placeholder="如：碳酸饮料" onChange={(e) => update({ category: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid--2">
            <Field label="SC 编号" htmlFor="p-sc" hint="自述字段，不做核验；可留空">
              <input id="p-sc" className="input" value={form.scCode ?? ''} placeholder="如 SC10644010000000" onChange={(e) => update({ scCode: e.target.value })} />
            </Field>
            <Field label="执行标准" htmlFor="p-standard" hint="自述字段，不做核验；可留空">
              <input id="p-standard" className="input" value={form.standardCode ?? ''} placeholder="如 GB/T 10792" onChange={(e) => update({ standardCode: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid--2">
            <Field label="净含量" htmlFor="p-net" hint="用于“整包”换算">
              <input
                id="p-net"
                className="input"
                type="number"
                min="0"
                step="0.1"
                value={form.basis.netContent ?? ''}
                onChange={(e) => update({ basis: { ...form.basis, netContent: e.target.value === '' ? null : Number(e.target.value) } })}
              />
            </Field>
            <Field label="净含量单位" htmlFor="p-netunit">
              <select id="p-netunit" className="select" value={form.basis.netUnit ?? 'g'} onChange={(e) => update({ basis: { ...form.basis, netUnit: e.target.value as 'g' | 'ml' } })}>
                <option value="g">g</option>
                <option value="ml">mL</option>
              </select>
            </Field>
          </div>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card className="stack">
          <h2 className="card__title">标示基准与营养成分表</h2>
          <Segmented
            value={form.basis.type}
            options={[
              { value: '100g', label: '每 100 g' },
              { value: '100ml', label: '每 100 mL' },
              { value: 'serving', label: '每份' },
            ]}
            onChange={(t) => update({ basis: { ...form.basis, type: t as Basis['type'] } })}
            ariaLabel="营养标示基准"
          />
          {form.basis.type === 'serving' ? (
            <div className="grid grid--2">
              <Field label="每份的量" htmlFor="p-serving">
                <input
                  id="p-serving"
                  className="input"
                  type="number"
                  min="0"
                  step="0.1"
                  value={form.basis.servingSize ?? ''}
                  onChange={(e) => update({ basis: { ...form.basis, servingSize: e.target.value === '' ? null : Number(e.target.value) } })}
                />
              </Field>
              <Field label="单位" htmlFor="p-sunit">
                <select id="p-sunit" className="select" value={form.basis.servingUnit ?? 'g'} onChange={(e) => update({ basis: { ...form.basis, servingUnit: e.target.value as 'g' | 'ml' } })}>
                  <option value="g">g</option>
                  <option value="ml">mL</option>
                </select>
              </Field>
            </div>
          ) : null}
          <div className="grid grid--2">
            {NUTRIENTS.map((n) => (
              <Field key={n.key} label={`${n.label}（${n.unit}）`} htmlFor={`p-${n.key}`}>
                <input
                  id={`p-${n.key}`}
                  className="input"
                  type="number"
                  min="0"
                  step={n.step}
                  inputMode="decimal"
                  value={(form.nutrition[n.key] as number | null | undefined) ?? ''}
                  onChange={(e) => setNutrient(n.key, e.target.value)}
                />
              </Field>
            ))}
          </div>
          <p className="tiny">留空表示未标示，不会补 0。</p>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="stack">
          <h2 className="card__title">配料与致敏</h2>
          <Field label="配料表" htmlFor="p-ing" hint="照原文抄，括号里的内容一并写上">
            <textarea id="p-ing" className="textarea" value={form.ingredientsText} onChange={(e) => update({ ingredientsText: e.target.value })} />
          </Field>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field__label" style={{ marginBottom: 6 }}>
              致敏物质声明（八类，可多选）
            </legend>
            <div className="grid grid--3">
              {allergenClasses.map((c) => (
                <label key={c.id} className="check">
                  <input type="checkbox" checked={form.allergenDeclared.includes(c.id)} onChange={() => toggleAllergen(c.id)} />
                  <span>{c.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="tiny">配料里出现致敏物质而这里没勾，自查会列为待改项。</p>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card className="stack">
          <h2 className="card__title">声称与问答</h2>
          <p className="card__sub">把包装上的宣传语逐条加进来。</p>
          <div className="chiprow">
            {QUICK_CLAIMS.map((c) => (
              <button key={c} type="button" className="filter" aria-pressed={form.claims.some((x) => x.text === c)} onClick={() => addClaim(c)}>
                {c}
              </button>
            ))}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
            <input
              className="input"
              value={claimText}
              placeholder="照原文输入"
              aria-label="输入包装上的原文声称"
              onChange={(e) => setClaimText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addClaim(claimText)
                }
              }}
            />
            <button type="button" className="btn btn--soft" onClick={() => addClaim(claimText)}>
              添加
            </button>
          </div>
          {form.claims.length ? (
            <ul className="stack stack--sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {form.claims.map((c: ProductClaim) => (
                <li key={c.text} className="row row--between card card--flat" style={{ padding: '8px 12px' }}>
                  <span>{c.text}</span>
                  <button type="button" className="link-btn" onClick={() => update({ claims: form.claims.filter((x) => x.text !== c.text) })}>
                    移除
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tiny">还没有声称。没有也可以保存。</p>
          )}

          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field__label" style={{ marginBottom: 6 }}>
              预设问答（最多 3 条，会随公示码展示）
            </legend>
            <div className="stack stack--sm">
              {merchantFaq.map((f) => (
                <label key={f.id} className="check">
                  <input type="checkbox" checked={(form.faq ?? []).some((x) => x.q === f.q.slice(0, 40))} onChange={() => toggleFaq(f.q, f.a)} />
                  <span>
                    {f.q}
                    <span className="tiny" style={{ display: 'block' }}>
                      {f.a}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="tiny">选几条常见问答，随公示页一起展示给消费者。</p>
        </Card>
      ) : null}

      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={save}>
          <Icon name="check" size={18} />
          保存档案
        </button>
        {step > 0 ? (
          <button type="button" className="btn btn--ghost" onClick={() => setStep((s) => s - 1)}>
            上一步
          </button>
        ) : null}
        {step < steps.length - 1 ? (
          <button type="button" className="btn btn--ghost" onClick={() => setStep((s) => s + 1)}>
            下一步
          </button>
        ) : null}
        <Link className="btn btn--ghost" to="/merchant/products">
          回到列表
        </Link>
      </div>

      {editId ? (
        <div className="btn-row">
          <Link className="btn btn--soft btn--sm" to="/merchant/check/claim">
            去跑三项自查
          </Link>
          <Link className="btn btn--soft btn--sm" to="/merchant/public">
            去生成公示码
          </Link>
        </div>
      ) : (
        <p className="tiny">草稿自动保存到个人空间。</p>
      )}
    </div>
  )
}
