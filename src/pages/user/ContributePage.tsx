import '../../styles/u3.css'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { ArchiveCard } from '../../components/domain'
import { Card, Disclaimer, Field, Notice, PageHead, Section, Segmented, SourceBadge, Steps } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { allProductById, allProducts, claims, demoProducts, foodCategories } from '../../lib/seed'
import { addContribution, getBusiness, getHistory, getProduct, listContributions, productToData } from '../../lib/models'
import { downloadJson, storageAvailable, uid } from '../../lib/store'
import type { Basis, Nutrition, ProductClaim, ProductData } from '../../lib/types'

/**
 * 众包贡献 `/contribute`（09 §2.21，支持 ?productId=…）
 * 三步说明 → 上传区（仅本页预览）→ 结构化字段表单 → 生成站内贡献包 → 我的贡献草稿。
 * 贡献包是本机 JSON，可导出后交给复核台；本轮不承诺在线提交。
 */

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

const SLOTS: { id: string; label: string }[] = [
  { id: 'front', label: '正面' },
  { id: 'ingredients', label: '配料表' },
  { id: 'nutrition', label: '营养成分表' },
]

const CLAIM_OPTIONS: { id: string; text: string }[] = claims.map((c) => ({ id: c.id, text: c.aliases[0] }))

interface FormState {
  name: string
  spec: string
  category: string
  basisType: Basis['type']
  servingSize: string
  servingUnit: 'g' | 'ml'
  nutrition: Nutrition
  ingredientsText: string
  claims: ProductClaim[]
}

const EMPTY_FORM: FormState = {
  name: '',
  spec: '',
  category: '',
  basisType: '100g',
  servingSize: '',
  servingUnit: 'g',
  nutrition: {},
  ingredientsText: '',
  claims: [],
}

function formFromProduct(p: ProductData): FormState {
  return {
    name: p.name,
    spec: p.spec ?? '',
    category: p.category ?? '',
    basisType: p.basis.type,
    servingSize: p.basis.servingSize ? String(p.basis.servingSize) : '',
    servingUnit: p.basis.servingUnit === 'ml' ? 'ml' : 'g',
    nutrition: { ...p.nutrition },
    ingredientsText: p.ingredientsText,
    claims: p.claims.map((c) => ({ ...c })),
  }
}

function buildPackage(product: ProductData) {
  return {
    app: 'food-verified',
    kind: 'contribution-draft',
    version: 1,
    exportedAt: new Date().toISOString(),
    note: '站内贡献草稿，尚未复核；交给复核台时说明来源。',
    product,
  }
}

export default function ContributePage() {
  const [params] = useSearchParams()
  const productId = params.get('productId') ?? ''
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [confirmed, setConfirmed] = useState(false)
  const [shots, setShots] = useState<{ slot: string; name: string; url: string }[]>([])
  const [last, setLast] = useState<ProductData | null>(null)
  const [tick, setTick] = useState(0)

  const prefill = useMemo(() => {
    if (!productId) return undefined
    const h = getHistory(productId)
    if (h) return h.product
    const d = allProductById.get(productId)
    if (d) return d
    const mp = getProduct(productId)
    if (mp) return productToData(mp, getBusiness())
    return undefined
  }, [productId])

  useEffect(() => {
    if (prefill) {
      setForm(formFromProduct(prefill))
      setConfirmed(false)
    }
  }, [prefill])

  const drafts = useMemo(() => (storageOk ? listContributions() : []), [storageOk, tick, last])

  const categoryOptions = useMemo(() => {
    const demoCats = allProducts.map((p) => p.category).filter(Boolean) as string[]
    const top = foodCategories.filter((c) => !c.parent).map((c) => c.name)
    return Array.from(new Set([...demoCats, ...top])).slice(0, 40)
  }, [])

  const setNutrient = (key: keyof Nutrition, raw: string) => {
    const num = raw.trim() === '' ? null : Number(raw)
    setForm((prev) => ({ ...prev, nutrition: { ...prev.nutrition, [key]: num === null || Number.isNaN(num) ? null : num } }))
  }

  const toggleClaim = (opt: { id: string; text: string }) => {
    setForm((prev) => {
      const exists = prev.claims.some((c) => c.text === opt.text)
      return { ...prev, claims: exists ? prev.claims.filter((c) => c.text !== opt.text) : [...prev.claims, { id: opt.id, text: opt.text }] }
    })
  }

  const pickShot = (slot: string, file: File | undefined) => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setShots((prev) => {
      const old = prev.find((s) => s.slot === slot)
      if (old) URL.revokeObjectURL(old.url)
      return [...prev.filter((s) => s.slot !== slot), { slot, name: file.name, url }]
    })
  }

  const submit = () => {
    if (!confirmed) return
    const basis: Basis =
      form.basisType === 'serving'
        ? { type: 'serving', servingSize: form.servingSize.trim() === '' ? null : Number(form.servingSize), servingUnit: form.servingUnit }
        : { type: form.basisType }
    const product: ProductData = {
      id: uid(),
      name: form.name.trim() || '未命名商品',
      spec: form.spec.trim() || undefined,
      category: form.category || undefined,
      basis,
      nutrition: form.nutrition,
      ingredientsText: form.ingredientsText,
      claims: form.claims,
      source: 'crowd',
      reviewed: false,
      note: '站内贡献草稿，尚未复核。',
    }
    addContribution(product, productId ? 'correction' : 'contribution')
    setLast(product)
    setConfirmed(false)
    setTick((t) => t + 1)
    toast('已生成贡献草稿，可在下方查看与导出')
  }

  const loadDraft = (p: ProductData) => {
    setForm(formFromProduct(p))
    setConfirmed(false)
    window.scrollTo({ top: 0 })
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="众包贡献" title="把标签信息交给复核台" lead="贡献包是一份结构化 JSON，复核台会逐项核对后决定是否入库。" />
        <Card>
          <ErrorState
            title="数据存储不可用"
            text="浏览器禁用了站点存储，贡献草稿保存不了。可以先手动录入核验，再换浏览器导出。"
            onRetry={() => setStorageOk(storageAvailable())}
            retryLabel="重新检查"
            detail="localStorage 读写失败（storageAvailable 返回 false）。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="众包贡献" title="把标签信息交给复核台" lead="贡献包是一份结构化 JSON，复核台会逐项核对后决定是否入库。" />

      <Steps steps={['拍照（可选）', '填标签信息', '生成贡献包']} current={1} />

      <Notice tone="sand">贡献草稿保存在你的个人空间，可随时导出或交给复核台。</Notice>

      {productId && prefill ? (
        <Notice tone="moss">
          已带入「{prefill.name}」的标签信息，核对后可以直接生成贡献包。
        </Notice>
      ) : null}
      {productId && !prefill ? (
        <Notice tone="ochre">没有找到这件商品的核验记录，表单保持空白，请照包装填写。</Notice>
      ) : null}

      <Card className="card--sunken">
        <MascotNote pose="write" text="照着包装抄，缺的项留空。留空会显示“未标示”，我不会替你补 0。" />
      </Card>

      <Section title="上传区" sub="可选；照片只在本页预览，不会写进贡献包">
        <div className="grid grid--3">
          {SLOTS.map((s) => {
            const shot = shots.find((x) => x.slot === s.id)
            return (
              <label className="u3-shot" key={s.id}>
                {shot ? <img src={shot.url} alt={`${s.label}照片预览`} /> : <Icon name="image" size={26} />}
                <span className="drop__label">{s.label}</span>
                <span className="tiny">{shot ? shot.name : '点这里选一张'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    pickShot(s.id, e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
            )
          })}
        </div>
        <p className="tiny" style={{ marginTop: 8 }}>
          需要带照片核验时，用 <Link to="/scan">拍照核验</Link>；贡献包只含结构化标签信息。
        </p>
      </Section>

      <Section title="标签信息" sub="结构化字段；声称只从已收录的说法里选">
        <div className="stack">
          <Card className="stack">
            <h2 className="card__title">基本信息</h2>
            <Field label="商品名称" htmlFor="c-name" hint="照包装写；留空会记为“未命名商品”">
              <input id="c-name" className="input" value={form.name} placeholder="如：白桃气泡水" onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            </Field>
            <div className="grid grid--2">
              <Field label="规格" htmlFor="c-spec">
                <input id="c-spec" className="input" value={form.spec} placeholder="如：500 mL" onChange={(e) => setForm((p) => ({ ...p, spec: e.target.value }))} />
              </Field>
              <Field label="品类" htmlFor="c-cat">
                <input id="c-cat" className="input" list="c-cat-options" value={form.category} placeholder="如：碳酸饮料" onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} />
                <datalist id="c-cat-options">
                  {categoryOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
            </div>
          </Card>

          <Card className="stack">
            <h2 className="card__title">标示基准</h2>
            <Segmented
              value={form.basisType}
              options={[
                { value: '100g', label: '每 100 g' },
                { value: '100ml', label: '每 100 mL' },
                { value: 'serving', label: '每份' },
              ]}
              onChange={(v) => setForm((p) => ({ ...p, basisType: v }))}
              ariaLabel="营养成分表标示基准"
            />
            {form.basisType === 'serving' ? (
              <div className="grid grid--2">
                <Field label="每份的量" htmlFor="c-serving" hint="缺这一项，营养类声称无法折算">
                  <input
                    id="c-serving"
                    className="input"
                    type="number"
                    min="0"
                    step="0.1"
                    value={form.servingSize}
                    placeholder="如 10"
                    onChange={(e) => setForm((p) => ({ ...p, servingSize: e.target.value }))}
                  />
                </Field>
                <Field label="单位" htmlFor="c-unit">
                  <select id="c-unit" className="select" value={form.servingUnit} onChange={(e) => setForm((p) => ({ ...p, servingUnit: e.target.value as 'g' | 'ml' }))}>
                    <option value="g">g</option>
                    <option value="ml">mL</option>
                  </select>
                </Field>
              </div>
            ) : null}
          </Card>

          <Card className="stack">
            <div className="row row--between">
              <h2 className="card__title">营养成分表</h2>
              <span className="tiny">留空 = 未标示</span>
            </div>
            <div className="grid grid--2">
              {NUTRIENTS.map((n) => (
                <Field key={n.key} label={`${n.label}（${n.unit}）`} htmlFor={`c-${n.key}`}>
                  <input
                    id={`c-${n.key}`}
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
            <p className="tiny">数值必须来自标签本身；不确定的项留空，不要猜。</p>
          </Card>

          <Card className="stack">
            <Field label="配料表" htmlFor="c-ing" hint="照原文抄，顿号分隔；括号里的内容一并写上">
              <textarea
                id="c-ing"
                className="textarea"
                value={form.ingredientsText}
                placeholder="如：水、赤藓糖醇、白砂糖、柠檬酸、食用香精"
                onChange={(e) => setForm((p) => ({ ...p, ingredientsText: e.target.value }))}
              />
            </Field>
          </Card>

          <Card className="stack">
            <h2 className="card__title">包装上的声称</h2>
            <p className="card__sub">从已收录的说法里选；没有收录的表述可先在结果页提问或补充说明。</p>
            <div className="chiprow">
              {CLAIM_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="filter"
                  aria-pressed={form.claims.some((c) => c.text === opt.text)}
                  onClick={() => toggleClaim(opt)}
                >
                  {opt.text}
                </button>
              ))}
            </div>
            {form.claims.length ? (
              <p className="tiny">已选 {form.claims.length} 条：{form.claims.map((c) => c.text).join('、')}</p>
            ) : (
              <p className="tiny">还没有选声称。没有声称也可以生成贡献包。</p>
            )}
          </Card>

          <Card className="stack">
            <label className="check">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>以上信息与包装一致。</span>
            </label>
            <div className="btn-row">
              <button type="button" className="btn btn--primary" onClick={submit} disabled={!confirmed} aria-disabled={!confirmed}>
                生成贡献包
                <Icon name="arrow-right" size={18} />
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setForm(EMPTY_FORM)}>
                清空表单
              </button>
            </div>
            {!confirmed ? <p className="field__hint">先勾选“以上信息与包装一致”。</p> : null}
          </Card>
        </div>
      </Section>

      {last ? (
        <Section title="贡献包已生成" sub="草稿，尚未复核">
          <Card className="stack stack--sm">
            <div className="row row--between">
              <strong>{last.name}</strong>
              <span className="tag tag--stone">草稿</span>
            </div>
            <p className="tiny">
              {last.claims.length} 条声称 · {last.ingredientsText ? '有配料表' : '无配料表'} · 来源角标 <SourceBadge kind="crowd" />
            </p>
            <pre className="u3-code">{JSON.stringify(buildPackage(last), null, 2)}</pre>
            <div className="btn-row">
              <button type="button" className="btn btn--soft btn--sm" onClick={() => downloadJson(`contribution-${last.id.slice(0, 8)}.json`, buildPackage(last))}>
                <Icon name="download" size={16} />
                导出 JSON
              </button>
              <Link className="btn btn--ghost btn--sm" to="/admin">
                交给复核台
              </Link>
            </div>
            <p className="tiny">导出的是一份结构化 JSON 贡献包，可交给复核台逐项核对。</p>
          </Card>
        </Section>
      ) : null}

      <Section title="我的贡献草稿" sub={`共 ${drafts.length} 份，保存在个人空间`}>
        {drafts.length ? (
          <div className="stack stack--sm">
            {drafts.map((d) => (
              <Card key={d.id} className="stack stack--sm">
                <div className="row row--between">
                  <strong className="u3-wrap-text">{d.product.name}</strong>
                  <span className="tag tag--stone">{d.status}</span>
                </div>
                <p className="tiny">
                  {d.product.spec ? `${d.product.spec} · ` : ''}
                  {d.product.claims.length} 条声称 · {new Date(d.at).toLocaleString('zh-CN')}
                </p>
                <div className="btn-row">
                  <button type="button" className="btn btn--soft btn--sm" onClick={() => downloadJson(`contribution-${d.id.slice(0, 8)}.json`, buildPackage(d.product))}>
                    <Icon name="download" size={16} />
                    导出 JSON
                  </button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => loadDraft(d.product)}>
                    带入表单
                  </button>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <>
            <Card>
              <EmptyState
                art="box"
                title="还没有贡献草稿"
                text="填一份标签信息并生成贡献包，它会出现在这里。草稿保存在个人空间，可导出 JSON 交给复核台。"
                actions={
                  <a className="btn btn--soft btn--sm" href="#c-name">
                    从商品名称开始填
                  </a>
                }
              />
            </Card>
            <div className="stack stack--sm" style={{ marginTop: 12 }}>
              <span className="tiny">下面是示例商品，非真实商品，仅用于说明贡献包结构。</span>
              {demoProducts.slice(0, 3).map((p, i) => (
                <ArchiveCard key={p.id} product={p} no={`A-${1023 + i}`} to={`/result/${p.id}`} claimCount={p.claims.length} />
              ))}
              <p className="tiny">
                {COPY.demoNote} <SourceBadge kind="demo" />
              </p>
            </div>
          </>
        )}
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
