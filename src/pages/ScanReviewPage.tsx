import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icons'
import { Mascot } from '../components/Mascot'
import { Card, Field, Notice, Segmented, SourceBadge, Steps } from '../components/ui'
import { COPY } from '../lib/copy'
import { claims, demoProducts, foodCategories, labelFixtures, loadLabelImage } from '../lib/seed'
import { draftToProduct, getDraft, loadDraftImage, newDraft, pushHistory, saveDraft, clearDraft, type ImageSlot, type ScanDraft } from '../lib/models'
import type { Basis, Nutrition, ProductClaim } from '../lib/types'

const NUTRIENTS: { key: keyof Nutrition; label: string; unit: string; step: string; placeholder: string }[] = [
  { key: 'energyKcal', label: '能量', unit: 'kcal', step: '1', placeholder: '如 18' },
  { key: 'protein', label: '蛋白质', unit: 'g', step: '0.1', placeholder: '如 0' },
  { key: 'fat', label: '脂肪', unit: 'g', step: '0.1', placeholder: '如 0' },
  { key: 'saturatedFat', label: '饱和脂肪', unit: 'g', step: '0.1', placeholder: '如 0' },
  { key: 'transFat', label: '反式脂肪', unit: 'g', step: '0.1', placeholder: '如 0' },
  { key: 'carb', label: '碳水化合物', unit: 'g', step: '0.1', placeholder: '如 4.5' },
  { key: 'sugar', label: '糖', unit: 'g', step: '0.1', placeholder: '如 4.2' },
  { key: 'fiber', label: '膳食纤维', unit: 'g', step: '0.1', placeholder: '如 0' },
  { key: 'sodium', label: '钠', unit: 'mg', step: '1', placeholder: '如 8' },
  { key: 'cholesterol', label: '胆固醇', unit: 'mg', step: '1', placeholder: '如 0' },
]

const SLOT_LABEL: Record<ImageSlot, string> = { front: '正面', ingredients: '配料表', nutrition: '营养成分表' }

const QUICK_CLAIMS = Array.from(new Set(claims.map((c) => c.aliases[0])))

/**
 * 转录确认 `/scan/review` —— 左原图右字段、置信度说明、必须勾选“与包装一致”（15 §3.4）
 * 当前为手动录入模式：字段由你填写，提交后用同一套规则判定。
 */
export default function ScanReviewPage() {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<ScanDraft>(() => getDraft() ?? newDraft('manual'))
  const [activeSlot, setActiveSlot] = useState<ImageSlot>('front')
  const [zoom, setZoom] = useState(false)
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [claimText, setClaimText] = useState('')
  const [touched, setTouched] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!getDraft()) saveDraft(draft)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let alive = true
    const example = draft.mode === 'example' ? labelFixtures.find((f) => f.productId === draft.exampleId) : undefined
    const jobs = draft.images.map((img) => {
      if (img.key.startsWith('example-') && example) {
        const file = img.slot === 'front' ? example.front : example.back
        return loadLabelImage(file).then((url) => [img.key, url] as const)
      }
      return loadDraftImage(img.key).then((url) => [img.key, url] as const)
    })
    Promise.all(jobs).then((pairs) => {
      if (!alive) return
      const next: Record<string, string> = {}
      for (const [k, v] of pairs) if (v) next[k] = v
      setImageUrls(next)
    })
    return () => {
      alive = false
    }
  }, [draft.images, draft.mode, draft.exampleId])

  const update = (patch: Partial<ScanDraft>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch }
      saveDraft(next)
      return next
    })
  }

  const setNutrient = (key: keyof Nutrition, raw: string) => {
    const num = raw.trim() === '' ? null : Number(raw)
    update({ nutrition: { ...draft.nutrition, [key]: num === null || Number.isNaN(num) ? null : num } })
    setTouched((t) => ({ ...t, [key]: true }))
  }

  const setBasis = (type: Basis['type']) => {
    if (type === 'serving') update({ basis: { type, servingSize: draft.basis.servingSize ?? null, servingUnit: draft.basis.servingUnit ?? 'g' } })
    else update({ basis: { type } })
  }

  const addClaim = (text: string) => {
    const t = text.trim()
    if (!t) return
    if (draft.claims.some((c) => c.text === t)) return
    const next: ProductClaim[] = [...draft.claims, { text: t }]
    update({ claims: next })
    setClaimText('')
  }

  const removeClaim = (text: string) => update({ claims: draft.claims.filter((c) => c.text !== text) })

  const categoryOptions = useMemo(() => {
    const demoCats = demoProducts.map((p) => p.category).filter(Boolean) as string[]
    const top = foodCategories.filter((c) => !c.parent).map((c) => c.name)
    return Array.from(new Set([...demoCats, ...top])).slice(0, 40)
  }, [])

  const currentImage = draft.images.find((i) => i.slot === activeSlot)
  const currentUrl = currentImage ? imageUrls[currentImage.key] : undefined
  const canSubmit = draft.confirmed

  const submit = () => {
    if (!canSubmit) return
    const product = draftToProduct(draft)
    pushHistory(product)
    clearDraft()
    navigate(`/result/${product.id}`)
  }

  return (
    <div className="stack stack--lg">
      {draft.mode === 'example' ? (
        <Notice tone="sand">
          示例模式：字段来自合成示例商品 <SourceBadge kind="demo" />，可以随意修改。
        </Notice>
      ) : draft.images.length ? (
        <Notice tone="sand">{COPY.recognizeFail}</Notice>
      ) : (
        <Notice tone="sand">{COPY.manualMode}：字段由你填写，提交后用同一套规则判定。</Notice>
      )}

      <header className="stack stack--sm">
        <Steps steps={['拍包装（可选）', '确认标签信息', '看核验结果']} current={1} />
        <div className="row" style={{ alignItems: 'center', gap: 10, flexWrap: 'nowrap' }}>
          <h1 style={{ flex: 1, minWidth: 0 }}>确认标签信息</h1>
          <div style={{ flex: 'none', width: 56 }} aria-hidden="true">
            <Mascot pose="question" size={56} />
          </div>
        </div>
        <p className="lead">照着包装填。空着的项会显示“未标示”，不会替你补 0。</p>
      </header>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', alignItems: 'start' }}>
        {/* 左：原图 */}
        <Card className="stack stack--sm">
          <div className="row row--between">
            <h2 className="card__title">原图</h2>
            <span className="tiny">{draft.images.length}/3 张</span>
          </div>
          {draft.images.length ? (
            <>
              <div className="seg" role="group" aria-label="切换照片">
                {draft.images.map((img) => (
                  <button key={img.slot} type="button" className="seg__item" aria-pressed={activeSlot === img.slot} onClick={() => setActiveSlot(img.slot)}>
                    {SLOT_LABEL[img.slot]}
                  </button>
                ))}
              </div>
              {currentUrl ? (
                <div className="photo" style={{ maxHeight: zoom ? 520 : 300, overflow: 'auto' }}>
                  <img
                    src={currentUrl}
                    alt={`${SLOT_LABEL[activeSlot]}照片`}
                    style={{ width: zoom ? '180%' : '100%', height: 'auto', cursor: 'zoom-in' }}
                    onClick={() => setZoom((z) => !z)}
                  />
                  <div className="photo__cap">
                    {SLOT_LABEL[activeSlot]} · {currentImage?.name}
                    <button type="button" className="link-btn" style={{ marginLeft: 8 }} onClick={() => setZoom((z) => !z)}>
                      {zoom ? '缩小' : '放大查看'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="skeleton" style={{ height: 220 }} />
              )}
            </>
          ) : (
            <div className="stack stack--sm" style={{ alignItems: 'center', padding: '18px 0' }}>
              <Mascot pose="card" size={110} />
              <p className="tiny" style={{ textAlign: 'center' }}>
                这次没有照片。没关系，字段照样可以填。
              </p>
              <Link className="link-btn" to="/scan">
                去补拍
              </Link>
            </div>
          )}
          <div className="stack stack--sm" style={{ borderTop: '1px dashed var(--rule-strong)', paddingTop: 12 }}>
            <span className="tiny">图例：</span>
            <div className="row" style={{ gap: 8 }}>
              <span className="tag tag--moss">高置信</span>
              <span className="tag tag--ochre">中置信</span>
              <span className="tag tag--stone">低置信</span>
              <span className="tag tag--plain">人工确认</span>
            </div>
            <p className="tiny">
              接入识别服务时，字段会按置信度着色；当前为手动录入，字段全部记为“人工确认”。每一项都必须由你核对。
            </p>
          </div>
        </Card>

        {/* 右：字段 */}
        <div className="stack">
          <Card className="stack">
            <h2 className="card__title">基本信息</h2>
            <Field label="商品名称" htmlFor="f-name" hint="照包装写即可，没有名字也可以留空">
              <input
                id="f-name"
                className="input"
                value={draft.name}
                placeholder="如：白桃气泡水"
                onChange={(e) => update({ name: e.target.value })}
                onBlur={() => setTouched((t) => ({ ...t, name: true }))}
              />
            </Field>
            <div className="grid grid--2">
              <Field label="规格" htmlFor="f-spec">
                <input id="f-spec" className="input" value={draft.spec} placeholder="如：500 mL" onChange={(e) => update({ spec: e.target.value })} />
              </Field>
              <Field label="品类" htmlFor="f-cat" hint="用于判断“脱脂”等只适用特定品类的声称">
                <input id="f-cat" className="input" list="cat-options" value={draft.category} placeholder="如：碳酸饮料" onChange={(e) => update({ category: e.target.value })} />
                <datalist id="cat-options">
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
              value={draft.basis.type}
              options={[
                { value: '100g', label: '每 100 g' },
                { value: '100ml', label: '每 100 mL' },
                { value: 'serving', label: '每份' },
              ]}
              onChange={setBasis}
              ariaLabel="营养成分表标示基准"
            />
            {draft.basis.type === 'serving' ? (
              <div className="grid grid--2">
                <Field label="每份的量" htmlFor="f-serving" hint="缺这一项，营养类声称无法折算">
                  <input
                    id="f-serving"
                    className="input"
                    type="number"
                    min="0"
                    step="0.1"
                    value={draft.basis.servingSize ?? ''}
                    placeholder="如 10"
                    onChange={(e) => update({ basis: { ...draft.basis, servingSize: e.target.value === '' ? null : Number(e.target.value) } })}
                  />
                </Field>
                <Field label="单位" htmlFor="f-unit">
                  <select
                    id="f-unit"
                    className="select"
                    value={draft.basis.servingUnit ?? 'g'}
                    onChange={(e) => update({ basis: { ...draft.basis, servingUnit: e.target.value as 'g' | 'ml' } })}
                  >
                    <option value="g">g</option>
                    <option value="ml">mL</option>
                  </select>
                </Field>
              </div>
            ) : null}
            <p className="tiny">按份标示时，也必须同时满足每 100 g(mL) 的含量要求。</p>
          </Card>

          <Card className="stack">
            <div className="row row--between">
              <h2 className="card__title">营养成分表</h2>
              <span className="tiny">留空 = 未标示</span>
            </div>
            <div className="grid grid--2">
              {NUTRIENTS.map((n) => (
                <Field key={n.key} label={`${n.label}（${n.unit}）`} htmlFor={`f-${n.key}`}>
                  <input
                    id={`f-${n.key}`}
                    className="input"
                    type="number"
                    min="0"
                    step={n.step}
                    inputMode="decimal"
                    placeholder={n.placeholder}
                    value={(draft.nutrition[n.key] as number | null | undefined) ?? ''}
                    onChange={(e) => setNutrient(n.key, e.target.value)}
                  />
                </Field>
              ))}
            </div>
            <p className="tiny">数值必须来自标签本身。扫描后请逐项核对；不确定的项留空，不要猜。</p>
          </Card>

          <Card className="stack">
            <Field label="配料表" htmlFor="f-ing" hint="照原文抄，顿号分隔；括号里的内容也一并写上">
              <textarea
                id="f-ing"
                className="textarea"
                value={draft.ingredientsText}
                placeholder="如：水、赤藓糖醇、白砂糖、柠檬酸、食用香精"
                onChange={(e) => update({ ingredientsText: e.target.value })}
              />
            </Field>
          </Card>

          <Card className="stack">
            <h2 className="card__title">包装上的声称</h2>
            <p className="card__sub">把正面、侧面上的宣传语逐条加进来。点下面的常用说法，或照原文输入。</p>
            <div className="chiprow">
              {QUICK_CLAIMS.map((c) => (
                <button key={c} type="button" className="filter" aria-pressed={draft.claims.some((x) => x.text === c)} onClick={() => addClaim(c)}>
                  {c}
                </button>
              ))}
            </div>
            <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
              <input
                className="input"
                value={claimText}
                placeholder="照原文输入，如：0 添加蔗糖"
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
            {draft.claims.length ? (
              <ul className="stack stack--sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {draft.claims.map((c) => (
                  <li key={c.text} className="row row--between card card--flat" style={{ padding: '8px 12px' }}>
                    <span>{c.text}</span>
                    <button type="button" className="link-btn" onClick={() => removeClaim(c.text)}>
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tiny">还没有加声称。没有声称也可以提交，结果页会写“这件商品没有可核验的声称”。</p>
            )}
          </Card>

          <Card className="stack">
            <label className="check">
              <input type="checkbox" checked={draft.confirmed} onChange={(e) => update({ confirmed: e.target.checked })} />
              <span>以上信息与包装一致。</span>
            </label>
            <p className="tiny">勾选后才能提交。草稿会自动保存在这台设备上。</p>
            <div className="btn-row">
              <button type="button" className="btn btn--primary" onClick={submit} disabled={!canSubmit} aria-disabled={!canSubmit}>
                提交核验
                <Icon name="arrow-right" size={18} />
              </button>
              <Link className="btn btn--ghost" to="/scan">
                返回上一步
              </Link>
            </div>
            {!canSubmit ? <p className="field__hint">先勾选“以上信息与包装一致”。</p> : null}
          </Card>
        </div>
      </div>

      {Object.keys(touched).length ? (
        <p className="tiny">草稿已自动保存。离开页面也不会丢。</p>
      ) : null}
    </div>
  )
}
