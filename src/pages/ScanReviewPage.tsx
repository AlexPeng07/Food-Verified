import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../styles/scan-review.css'
import { Icon } from '../components/Icons'
import { Mascot } from '../components/Mascot'
import { Card, Field, Notice, Segmented, SourceBadge, Steps } from '../components/ui'
import { archiveProducts, claims, demoProducts, foodCategories, labelFixtures, loadLabelImage } from '../lib/seed'
import { draftToProduct, getDraft, loadDraftImage, newDraft, pushHistory, saveDraft, clearDraft, type ImageSlot, type ScanDraft } from '../lib/models'
import { applyRecognizedToDraft, getVisionStatus, recognizeLabel, type VisionFailReason, type VisionServiceStatus } from '../lib/vision'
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

interface Region {
  top: number
  left: number
  width: number
  height: number
}

interface FieldTarget {
  slot: ImageSlot
  label: string
  region: Region
}

/** 字段 → 原图对照区域（百分比）。照片角度不同时只作取景提示，不声称是 OCR 坐标 */
const FIELD_TARGETS: Record<string, FieldTarget> = {
  name: { slot: 'front', label: '商品名称', region: { top: 18, left: 8, width: 84, height: 24 } },
  spec: { slot: 'front', label: '规格 / 净含量', region: { top: 40, left: 8, width: 84, height: 16 } },
  category: { slot: 'front', label: '品类', region: { top: 18, left: 8, width: 84, height: 24 } },
  claims: { slot: 'front', label: '包装上的声称', region: { top: 44, left: 6, width: 88, height: 32 } },
  ingredients: { slot: 'ingredients', label: '配料表', region: { top: 4, left: 6, width: 88, height: 28 } },
  basis: { slot: 'nutrition', label: '标示基准', region: { top: 12, left: 8, width: 84, height: 16 } },
  nutrition: { slot: 'nutrition', label: '营养成分表', region: { top: 14, left: 6, width: 88, height: 56 } },
}

function fieldTarget(field: string): FieldTarget | null {
  if (field in FIELD_TARGETS) return FIELD_TARGETS[field]
  if (field.startsWith('nut.')) return FIELD_TARGETS.nutrition
  return null
}

function visionFailMessage(reason: VisionFailReason | ''): string {
  if (reason === 'unconfigured') return '当前环境未启用自动识别，已为你展开手动填写。'
  if (reason === 'too_large') return '照片体积偏大，识别服务没有接收；可以重拍更清晰的照片，或展开手动填写。'
  if (reason === 'rate_limited') return '识别请求较频繁，稍等片刻再点“重新识别”；也可以展开手动填写。'
  return '可以点“重新识别”再试一次，或展开手动填写。'
}

function basisLabel(basis: Basis): string {
  if (basis.type === '100ml') return '每 100 mL'
  if (basis.type === 'serving') return basis.servingSize ? `每份 ${basis.servingSize} ${basis.servingUnit === 'ml' ? 'mL' : 'g'}` : '每份（份量未填）'
  return '每 100 g'
}

/**
 * 转录确认 `/scan/review` —— 左原图右字段、点击字段高亮原图对照区、已识别与人工确认标注。
 * 识别服务是可选的加速器：未配置或调用失败时，字段照样可以直接手动填写。
 */
export default function ScanReviewPage() {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<ScanDraft>(() => getDraft() ?? newDraft('manual'))
  const [activeSlot, setActiveSlot] = useState<ImageSlot>('front')
  const [activeField, setActiveField] = useState('')
  const [zoom, setZoom] = useState(false)
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [claimText, setClaimText] = useState('')
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [vision, setVision] = useState<VisionServiceStatus | null>(null)
  const [visionBusy, setVisionBusy] = useState(false)
  const [visionMsg, setVisionMsg] = useState<'ok' | VisionFailReason | ''>('')
  const [visionSummary, setVisionSummary] = useState('')
  const [manualOpen, setManualOpen] = useState(false)
  const autoStartedRef = useRef(false)

  useEffect(() => {
    if (!getDraft()) saveDraft(draft)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let alive = true
    getVisionStatus().then((s) => {
      if (alive) setVision(s)
    })
    return () => {
      alive = false
    }
  }, [])

  /* 自动识别：进入确认页后，有真实照片就自动转录并填入全部字段，用户无需手打 */
  useEffect(() => {
    if (!vision) return
    if (autoStartedRef.current) return
    if (draft.mode === 'example' || draft.mode === 'archive') return
    const hasRealPhoto = draft.images.some((img) => !img.key.startsWith('example-'))
    if (!hasRealPhoto) return
    if (draft.recognition) {
      setVisionMsg('ok')
      return
    }
    autoStartedRef.current = true
    if (!vision.configured) {
      setVisionMsg('unconfigured')
      setVisionSummary('')
      setManualOpen(true)
      return
    }
    void runVision()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vision, draft.images, draft.recognition, draft.mode])

  useEffect(() => {
    let alive = true
    const example = draft.mode === 'example' ? labelFixtures.find((f) => f.productId === draft.exampleId) : undefined
    const archiveProduct = draft.mode === 'archive' ? archiveProducts.find((p) => p.id === draft.exampleId) : undefined
    const jobs = draft.images.map((img): Promise<readonly [string, string | null]> => {
      if (img.key.startsWith('example-')) {
        if (example) {
          const file = img.slot === 'front' ? example.front : example.back
          return loadLabelImage(file).then((url) => [img.key, url] as const)
        }
        if (archiveProduct) {
          const file = img.slot === 'front' ? archiveProduct.images?.front : archiveProduct.images?.back
          return Promise.resolve([img.key, file ? `/archive/${file}` : null] as const)
        }
        return Promise.resolve([img.key, null] as const)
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

  const update = (patch: Partial<ScanDraft>, clearConf: string[] = []) => {
    setDraft((prev) => {
      let next: ScanDraft = { ...prev, ...patch }
      if (clearConf.length && prev.recognition) {
        const conf = { ...prev.recognition.confidence }
        let changed = false
        for (const k of clearConf) {
          if (k in conf) {
            delete conf[k]
            changed = true
          }
        }
        if (changed) next = { ...next, recognition: { ...prev.recognition, confidence: conf } }
      }
      saveDraft(next)
      return next
    })
  }

  const markManual = (key: string) => setTouched((t) => ({ ...t, [key]: true }))

  const focusField = (field: string) => {
    setActiveField(field)
    const target = fieldTarget(field)
    if (target && draft.images.some((i) => i.slot === target.slot)) setActiveSlot(target.slot)
  }

  const setNutrient = (key: keyof Nutrition, raw: string) => {
    const num = raw.trim() === '' ? null : Number(raw)
    const confKey = `nut.${String(key)}`
    update({ nutrition: { ...draft.nutrition, [key]: num === null || Number.isNaN(num) ? null : num } }, [confKey])
    markManual(confKey)
  }

  const setBasis = (type: Basis['type']) => {
    if (type === 'serving') update({ basis: { type, servingSize: draft.basis.servingSize ?? null, servingUnit: draft.basis.servingUnit ?? 'g' } }, ['basisType'])
    else update({ basis: { type } }, ['basisType'])
    markManual('basisType')
  }

  const addClaim = (text: string) => {
    const t = text.trim()
    if (!t) return
    if (draft.claims.some((c) => c.text === t)) return
    const next: ProductClaim[] = [...draft.claims, { text: t }]
    update({ claims: next }, ['claims'])
    markManual('claims')
    setClaimText('')
  }

  const removeClaim = (text: string) => {
    update({ claims: draft.claims.filter((c) => c.text !== text) }, ['claims'])
    markManual('claims')
  }

  const runVision = async () => {
    if (visionBusy || !draft.images.length) return
    const loaded = await Promise.all(
      draft.images
        .filter((img) => !img.key.startsWith('example-'))
        .map(async (img) => ({ slot: img.slot, dataUrl: await loadDraftImage(img.key) })),
    )
    const images = loaded.filter((x): x is { slot: ImageSlot; dataUrl: string } => Boolean(x.dataUrl))
    if (!images.length) {
      setVisionMsg('failed')
      setVisionSummary('')
      setManualOpen(true)
      return
    }
    setVisionBusy(true)
    setVisionMsg('')
    setVisionSummary('')
    const result = await recognizeLabel(images)
    setVisionBusy(false)
    if (!result.ok) {
      setVisionMsg(result.reason)
      setManualOpen(true)
      return
    }
    const prev = draft
    const next = applyRecognizedToDraft(prev, result.data)
    saveDraft(next)
    setDraft(next)
    const filledKeys = Object.keys(next.recognition?.confidence ?? {})
    const parts: string[] = []
    parts.push(filledKeys.length ? `已自动填入 ${filledKeys.length} 项字段` : '照片里的字段已核对')
    const newClaims = next.claims.length - prev.claims.length
    if (newClaims > 0) parts.push(`新增 ${newClaims} 条包装声称`)
    parts.push('未在标签上标出的营养项保持留空，不补 0')
    parts.push('核对无误即可查看结论；需要修改可展开“手动修改”')
    setVisionSummary(`${parts.join('；')}。`)
    setVisionMsg('ok')
    setActiveField('')
  }

  const categoryOptions = useMemo(() => {
    const demoCats = demoProducts.map((p) => p.category).filter(Boolean) as string[]
    const top = foodCategories.filter((c) => !c.parent).map((c) => c.name)
    return Array.from(new Set([...demoCats, ...top])).slice(0, 40)
  }, [])

  const confidence = draft.recognition?.confidence ?? {}
  const confidenceTag = (key: string, manualKey?: string) => {
    const mk = manualKey ?? key
    if (touched[mk]) return <span className="tag tag--plain">人工确认</span>
    if (confidence[key] !== undefined) return <span className="tag tag--moss">已识别</span>
    return null
  }

  const currentImage = draft.images.find((i) => i.slot === activeSlot)
  const currentUrl = currentImage ? imageUrls[currentImage.key] : undefined

  const target = activeField ? fieldTarget(activeField) : null
  const targetUploaded = target ? draft.images.some((i) => i.slot === target.slot) : false
  const highlight = target && targetUploaded && target.slot === activeSlot ? target : null

  const hasPhoto = draft.images.length > 0 && draft.mode !== 'example' && draft.mode !== 'archive'
  const showVisionCard = hasPhoto && vision?.configured === true
  const hasAnyInfo = Boolean(
    draft.name.trim() ||
      draft.spec.trim() ||
      draft.ingredientsText.trim() ||
      draft.claims.length ||
      Object.values(draft.nutrition).some((v) => v !== null && v !== undefined),
  )
  const canSubmit = !visionBusy && hasAnyInfo
  const manualByDefault = !draft.images.length && draft.mode !== 'example' && draft.mode !== 'archive'
  const manualVisible = manualOpen || manualByDefault

  const submit = () => {
    if (!canSubmit) return
    const next: ScanDraft = { ...draft, confirmed: true }
    saveDraft(next)
    const product = draftToProduct(next)
    pushHistory(product)
    clearDraft()
    navigate(`/result/${product.id}`)
  }

  return (
    <div className="stack stack--lg">
      {draft.mode === 'archive' ? (
        <Notice tone="sand">
          已带入社区上传档案字段 <SourceBadge kind="provided" />，可直接确认查看结论，也可展开手动修改。
        </Notice>
      ) : draft.mode === 'example' ? (
        <Notice tone="sand">
          示例模式：已自动填入示例商品字段 <SourceBadge kind="demo" />，可直接确认查看结论，也可展开手动修改。
        </Notice>
      ) : hasPhoto ? (
        visionBusy ? (
          <Notice tone="sand">正在识别照片里的标签，并自动填入名称、配料和营养表……</Notice>
        ) : visionMsg === 'ok' ? (
          <Notice tone="moss">识别结果已自动填入，无需手打；核对无误即可点“确认并查看结论”。</Notice>
        ) : visionMsg ? (
          <Notice tone="ochre">{visionFailMessage(visionMsg)}</Notice>
        ) : vision === null ? (
          <Notice tone="sand">正在准备自动识别……</Notice>
        ) : vision.configured ? (
          <Notice tone="sand">即将自动识别照片并填入字段。</Notice>
        ) : (
          <Notice tone="sand">{visionFailMessage('unconfigured')}</Notice>
        )
      ) : (
        <Notice tone="sand">手动录入模式：照着包装填写下方表单即可；也可以返回上一步上传照片，让字段自动识别填入。</Notice>
      )}

      <header className="stack stack--sm">
        <Steps steps={manualByDefault ? ['手动录入', '核对信息', '看核验结果'] : ['拍包装（可选）', '自动填好并核对', '看核验结果']} current={1} />
        <div className="row" style={{ alignItems: 'center', gap: 10, flexWrap: 'nowrap' }}>
          <h1 style={{ flex: 1, minWidth: 0 }}>{manualByDefault ? '手动录入标签信息' : '核对标签信息'}</h1>
          <div style={{ flex: 'none', width: 56 }} aria-hidden="true">
            <Mascot pose="magnifier" size={56} />
          </div>
        </div>
        <p className="lead">
          {manualByDefault
            ? '没有照片也能录入：名称、配料表和营养成分表分两栏填写，填多少算多少；留空的项会显示「未标示」，不会补 0。'
            : '照片会自动识别成字段并填入，正常流程不需要手打；需要改时再展开“手动修改”。'}
        </p>
      </header>

      {showVisionCard ? (
        <Card className="card--sunken stack stack--sm">
          <div className="row row--between" style={{ gap: 10, flexWrap: 'wrap' }}>
            <div className="stack" style={{ gap: 4, flex: '1 1 220px' }}>
              <h2 className="card__title">自动识别</h2>
              <p className="tiny">进入本页会自动把照片发给识别服务并填入字段；需要修改时展开下方“手动修改”。</p>
            </div>
            <button type="button" className="btn btn--soft btn--sm" onClick={() => void runVision()} disabled={visionBusy}>
              <Icon name="scan" size={16} />
              {visionBusy ? '正在识别…' : '重新识别'}
            </button>
          </div>
          {visionMsg === 'ok' && visionSummary ? <p className="tiny">{visionSummary}</p> : null}
        </Card>
      ) : null}

      <div
        className={manualByDefault ? 'review-manual-layout' : 'grid'}
        style={manualByDefault ? undefined : { gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', alignItems: 'start' }}
      >
        {/* 左：原图（手动录入无照片时不占空栏） */}
        {!manualByDefault ? (
        <Card className="stack stack--sm">
          <div className="row row--between">
            <h2 className="card__title">原图</h2>
            <span className="tiny">{draft.images.length}/3 张</span>
          </div>
          {draft.images.length ? (
            <>
              <div className="seg" role="group" aria-label="切换照片">
                {draft.images.map((img) => (
                  <button
                    key={img.slot}
                    type="button"
                    className="seg__item"
                    aria-pressed={activeSlot === img.slot}
                    onClick={() => {
                      setActiveSlot(img.slot)
                      setActiveField('')
                    }}
                  >
                    {SLOT_LABEL[img.slot]}
                  </button>
                ))}
              </div>
              {target && !targetUploaded ? (
                <p className="tiny" style={{ color: 'var(--ochre)' }}>
                  还没上传{SLOT_LABEL[target.slot]}照片，暂时无法在原图上对照“{target.label}”。
                </p>
              ) : null}
              {currentUrl ? (
                <div className="photo" style={{ maxHeight: zoom ? 520 : 300, overflow: 'auto' }}>
                  <div
                    className={`photo__stage${zoom ? ' photo__stage--zoom' : ''}`}
                    onClick={() => setZoom((z) => !z)}
                    role="button"
                    tabIndex={-1}
                    aria-label={zoom ? '点击缩小照片' : '点击放大照片'}
                  >
                    <img src={currentUrl} alt={`${SLOT_LABEL[activeSlot]}照片`} style={{ cursor: 'zoom-in' }} />
                    {highlight ? (
                      <div
                        className="photo__hl"
                        style={{
                          top: `${highlight.region.top}%`,
                          left: `${highlight.region.left}%`,
                          width: `${highlight.region.width}%`,
                          height: `${highlight.region.height}%`,
                        }}
                      >
                        <span className="photo__hl-tag">对照：{highlight.label}</span>
                      </div>
                    ) : null}
                  </div>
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
              <p className="tiny">点右侧任意字段，会在原图上框出对应区域作对照；框只是取景提示，实际位置以照片为准。</p>
            </>
          ) : (
            <div className="stack stack--sm" style={{ alignItems: 'center', padding: '18px 0' }}>
              <Mascot pose="card" size={110} />
              <p className="tiny" style={{ textAlign: 'center' }}>
                这次没有照片，可以在下方手动填写。
              </p>
              <Link className="link-btn" to="/scan">
                去补拍
              </Link>
            </div>
          )}
          <div className="stack stack--sm" style={{ borderTop: '1px dashed var(--rule-strong)', paddingTop: 12 }}>
            <span className="tiny">图例：</span>
            <div className="row" style={{ gap: 8 }}>
              <span className="tag tag--moss">已识别</span>
              <span className="tag tag--plain">人工确认</span>
            </div>
            <p className="tiny">自动识别结果可直接核对；改动过的字段记为“人工确认”，核对后即可查看结论。</p>
          </div>
        </Card>
        ) : null}

        {/* 字段：有照片时在右栏；手动录入时铺满整行并分两栏 */}
        <div className="stack">
          {!visionBusy && (draft.recognition || draft.mode === 'example' || draft.mode === 'archive') ? (
            <Card className="stack review-summary">
              <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
                <h2 className="card__title">
                  {draft.mode === 'archive' ? '档案带入的商品信息' : draft.mode === 'example' ? '示例商品信息' : draft.recognition ? '已自动填入的信息' : '当前录入的信息'}
                </h2>
                <span className="tiny">点任意一项可在左侧原图查看对照</span>
              </div>
              <div className="review-summary__rows">
                <button type="button" className="review-summary__row" onClick={() => focusField('name')}>
                  <span className="review-summary__k">商品名称</span>
                  <span className="review-summary__v">
                    {draft.name || '照片未提及'}
                    {confidenceTag('name')}
                  </span>
                </button>
                <button type="button" className="review-summary__row" onClick={() => focusField('spec')}>
                  <span className="review-summary__k">规格</span>
                  <span className="review-summary__v">
                    {draft.spec || '照片未提及'}
                    {confidenceTag('spec')}
                  </span>
                </button>
                <button type="button" className="review-summary__row" onClick={() => focusField('category')}>
                  <span className="review-summary__k">品类</span>
                  <span className="review-summary__v">
                    {draft.category || '照片未提及'}
                    {confidenceTag('category')}
                  </span>
                </button>
                <button type="button" className="review-summary__row" onClick={() => focusField('basis')}>
                  <span className="review-summary__k">标示基准</span>
                  <span className="review-summary__v">
                    {basisLabel(draft.basis)}
                    {confidenceTag('basisType')}
                  </span>
                </button>
                <button type="button" className="review-summary__row" onClick={() => focusField('ingredients')}>
                  <span className="review-summary__k">配料表</span>
                  <span className="review-summary__v">
                    {draft.ingredientsText || '照片未提及'}
                    {confidenceTag('ingredientsText')}
                  </span>
                </button>
                <button type="button" className="review-summary__row" onClick={() => focusField('claims')}>
                  <span className="review-summary__k">包装声称</span>
                  <span className="review-summary__v">
                    {draft.claims.length ? draft.claims.map((c) => c.text).join('、') : '照片未提及'}
                    {confidenceTag('claims')}
                  </span>
                </button>
              </div>
              <div className="stack stack--sm">
                <div className="row row--between">
                  <span className="tiny">营养成分表（{basisLabel(draft.basis)}）</span>
                  {confidenceTag('nutrition')}
                </div>
                <div className="review-summary__nut">
                  {NUTRIENTS.map((n) => {
                    const v = draft.nutrition[n.key] as number | null | undefined
                    const missing = v === null || v === undefined
                    return (
                      <span key={n.key} className={`review-nut${missing ? ' review-nut--missing' : ''}`}>
                        <span>{n.label}</span>
                        <b className="num">{missing ? '未标示' : `${v} ${n.unit}`}</b>
                      </span>
                    )
                  })}
                </div>
              </div>
            </Card>
          ) : null}

          <details
            className={`card review-manual stack${manualByDefault ? ' review-manual--manual' : ''}`}
            open={manualVisible}
            onToggle={(e) => setManualOpen(e.currentTarget.open)}
          >
            {!manualByDefault ? (
              <summary className="review-manual__summary">
                <span>手动修改 / 补充识别结果</span>
                <span className="tiny">自动识别无误时无需展开</span>
              </summary>
            ) : null}
            <div className={manualByDefault ? 'review-manual__body review-manual__body--grid' : 'stack'} style={{ marginTop: manualByDefault ? 0 : 14 }}>
          <Card className="stack review-card--basic">
            <h2 className="card__title">基本信息</h2>
            <Field label="商品名称" htmlFor="f-name" hint="照包装写即可，没有名字也可以留空" badge={confidenceTag('name', 'name')}>
              <input
                id="f-name"
                className="input"
                value={draft.name}
                placeholder="如：白桃气泡水"
                onFocus={() => focusField('name')}
                onChange={(e) => {
                  update({ name: e.target.value }, ['name'])
                  markManual('name')
                }}
                onBlur={() => markManual('name')}
              />
            </Field>
            <div className="grid grid--2">
              <Field label="规格" htmlFor="f-spec" badge={confidenceTag('spec', 'spec')}>
                <input
                  id="f-spec"
                  className="input"
                  value={draft.spec}
                  placeholder="如：500 mL"
                  onFocus={() => focusField('spec')}
                  onChange={(e) => {
                    update({ spec: e.target.value }, ['spec'])
                    markManual('spec')
                  }}
                />
              </Field>
              <Field label="品类" htmlFor="f-cat" hint="用于判断“脱脂”等只适用特定品类的声称" badge={confidenceTag('category', 'category')}>
                <input
                  id="f-cat"
                  className="input"
                  list="cat-options"
                  value={draft.category}
                  placeholder="如：碳酸饮料"
                  onFocus={() => focusField('category')}
                  onChange={(e) => {
                    update({ category: e.target.value }, ['category'])
                    markManual('category')
                  }}
                />
                <datalist id="cat-options">
                  {categoryOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
            </div>
          </Card>

          <Card className="stack review-card--basis">
            <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <h2 className="card__title">标示基准</h2>
              {confidenceTag('basisType', 'basisType')}
            </div>
            <div
              onFocus={() => focusField('basis')}
              onClick={() => {
                if (draft.images.some((i) => i.slot === 'nutrition')) setActiveField('basis')
              }}
            >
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
            </div>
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
                    onFocus={() => focusField('basis')}
                    onChange={(e) => {
                      update({ basis: { ...draft.basis, servingSize: e.target.value === '' ? null : Number(e.target.value) } }, ['basisType'])
                      markManual('basisType')
                    }}
                  />
                </Field>
                <Field label="单位" htmlFor="f-unit">
                  <select
                    id="f-unit"
                    className="select"
                    value={draft.basis.servingUnit ?? 'g'}
                    onFocus={() => focusField('basis')}
                    onChange={(e) => {
                      update({ basis: { ...draft.basis, servingUnit: e.target.value as 'g' | 'ml' } }, ['basisType'])
                      markManual('basisType')
                    }}
                  >
                    <option value="g">g</option>
                    <option value="ml">mL</option>
                  </select>
                </Field>
              </div>
            ) : null}
            <p className="tiny">按份标示时，也必须同时满足每 100 g(mL) 的含量要求。</p>
          </Card>

          <Card className="stack review-card--nutrition">
            <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <h2 className="card__title">营养成分表</h2>
              <span className="row" style={{ gap: 6 }}>
                {confidenceTag('nutrition', 'nutrition')}
                <span className="tiny">留空 = 未标示</span>
              </span>
            </div>
            <div className="grid grid--2">
              {NUTRIENTS.map((n) => {
                const confKey = `nut.${String(n.key)}`
                return (
                  <Field key={n.key} label={`${n.label}（${n.unit}）`} htmlFor={`f-${n.key}`} badge={confidenceTag(confKey, confKey)}>
                    <input
                      id={`f-${n.key}`}
                      className="input"
                      type="number"
                      min="0"
                      step={n.step}
                      inputMode="decimal"
                      placeholder={n.placeholder}
                      value={(draft.nutrition[n.key] as number | null | undefined) ?? ''}
                      onFocus={() => focusField(confKey)}
                      onChange={(e) => setNutrient(n.key, e.target.value)}
                    />
                  </Field>
                )
              })}
            </div>
            <p className="tiny">数值来自标签本身；识别后可以核对修改，不确定的项留空。</p>
          </Card>

          <Card className="stack review-card--ingredients">
            <Field label="配料表" htmlFor="f-ing" hint="照原文抄，顿号分隔；括号里的内容也一并写上" badge={confidenceTag('ingredientsText', 'ingredientsText')}>
              <textarea
                id="f-ing"
                className="textarea"
                value={draft.ingredientsText}
                placeholder="如：水、赤藓糖醇、白砂糖、柠檬酸、食用香精"
                onFocus={() => focusField('ingredients')}
                onChange={(e) => {
                  update({ ingredientsText: e.target.value }, ['ingredientsText'])
                  markManual('ingredientsText')
                }}
              />
            </Field>
          </Card>

          <Card className="stack review-card--claims">
            <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <h2 className="card__title">包装上的声称</h2>
              {confidenceTag('claims', 'claims')}
            </div>
            <p className="card__sub">把正面、侧面上的宣传语逐条加进来。点下面的常用说法，或照原文输入。</p>
            <div className="chiprow">
              {QUICK_CLAIMS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="filter"
                  aria-pressed={draft.claims.some((x) => x.text === c)}
                  onClick={() => {
                    addClaim(c)
                    focusField('claims')
                  }}
                >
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
                onFocus={() => focusField('claims')}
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
              <p className="tiny">还没有加声称。也可以直接确认，结果页会按配料表与营养成分表生成逐条解读。</p>
            )}
          </Card>
            </div>
          </details>

          <Card className="stack">
            <p className="tiny">确认后会用同一套规则生成四态结论与条款依据；草稿自动保存到个人空间。</p>
            <div className="btn-row">
              <button type="button" className="btn btn--primary" onClick={submit} disabled={!canSubmit} aria-disabled={!canSubmit}>
                确认并查看结论
                <Icon name="arrow-right" size={18} />
              </button>
              <Link className="btn btn--ghost" to="/scan">
                返回上一步
              </Link>
            </div>
            {!canSubmit ? (
              <p className="field__hint">
                {visionBusy
                  ? '正在自动识别照片…'
                  : manualByDefault
                    ? '填写商品名称、配料表或任意营养数值中的至少一项，就可以确认查看结论。'
                    : '先上传包装照片自动识别，或展开“手动修改”填写至少一项信息。'}
              </p>
            ) : null}
          </Card>
        </div>
      </div>

      {Object.keys(touched).length ? (
        <p className="tiny">草稿已自动保存。离开页面也不会丢。</p>
      ) : null}
    </div>
  )
}
