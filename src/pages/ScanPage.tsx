import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FeatureIcon, Icon } from '../components/Icons'
import { Mascot } from '../components/Mascot'
import { Card, Notice, SourceBadge, Steps } from '../components/ui'
import {
  addDraftImage,
  clearDraft,
  getDraft,
  loadDraftImage,
  newDraft,
  removeDraftImage,
  saveDraft,
  type DraftImage,
  type ImageSlot,
} from '../lib/models'
import { archiveProducts, demoProducts, labelFixtures, loadLabelImage } from '../lib/seed'

const SLOTS: { slot: ImageSlot; label: string; hint: string }[] = [
  { slot: 'front', label: '正面', hint: '有宣传语的那一面' },
  { slot: 'ingredients', label: '配料表', hint: '配料表那一块' },
  { slot: 'nutrition', label: '营养表', hint: '营养成分表那一块' },
]

/**
 * 拍照上传 `/scan` —— 三个虚线上传位、拍摄指引、手输入口（15 §3.3）
 * 拍照是可选的：没有照片也能走完整个核验流程。
 */
export default function ScanPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [draftId, setDraftId] = useState<string>(() => getDraft()?.id ?? '')
  const [images, setImages] = useState<DraftImage[]>(() => getDraft()?.images ?? [])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<ImageSlot | null>(null)
  const [error, setError] = useState<string>('')
  const inputs = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    let alive = true
    Promise.all(images.map((i) => loadDraftImage(i.key).then((url) => [i.key, url] as const))).then((pairs) => {
      if (!alive) return
      const next: Record<string, string> = {}
      for (const [k, v] of pairs) if (v) next[k] = v
      setThumbs(next)
    })
    return () => {
      alive = false
    }
  }, [images])

  const onPick = async (slot: ImageSlot, file?: File) => {
    if (!file) return
    setBusy(slot)
    setError('')
    try {
      const img = await addDraftImage(slot, file)
      const d = getDraft()
      if (d) setDraftId(d.id)
      setImages((prev) => [...prev.filter((i) => i.slot !== slot), img])
    } catch (e) {
      setError(e instanceof Error ? e.message : '这张图片读不了，换一张试试。')
    } finally {
      setBusy(null)
    }
  }

  const onRemove = async (slot: ImageSlot) => {
    await removeDraftImage(slot)
    setImages((prev) => prev.filter((i) => i.slot !== slot))
  }

  const startExample = async (productId: string) => {
    const real = archiveProducts.find((x) => x.id === productId)
    if (real) {
      const d = newDraft('archive')
      d.exampleId = real.id
      d.name = real.name
      d.spec = real.spec ?? ''
      d.category = real.category ?? ''
      d.basis = real.basis
      d.nutrition = { ...real.nutrition }
      d.ingredientsText = real.ingredientsText
      d.claims = real.claims.map((c) => ({ ...c }))
      const list: DraftImage[] = []
      if (real.images?.front) {
        list.push({ slot: 'front', key: `example-${real.id}-front`, name: real.images.front, width: 800, height: 800, kb: 0, brightness: 128, warnings: [] })
      }
      if (real.images?.back) {
        list.push({ slot: 'nutrition', key: `example-${real.id}-nutrition`, name: real.images.back, width: 899, height: 899, kb: 0, brightness: 128, warnings: [] })
      }
      d.images = list
      saveDraft(d)
      navigate('/scan/review')
      return
    }
    const p = demoProducts.find((x) => x.id === productId)
    if (!p) return
    const fixture = labelFixtures.find((f) => f.productId === p.id)
    const d = newDraft('example')
    d.exampleId = p.id
    d.name = p.name
    d.spec = p.spec ?? ''
    d.category = p.category ?? ''
    d.basis = p.basis
    d.nutrition = p.nutrition
    d.ingredientsText = p.ingredientsText
    d.claims = p.claims
    if (fixture) {
      const [front, back] = await Promise.all([loadLabelImage(fixture.front), loadLabelImage(fixture.back)])
      const list: DraftImage[] = []
      if (front) list.push({ slot: 'front', key: `example-${p.id}-front`, name: fixture.front, width: 900, height: 1200, kb: 0, brightness: 128, warnings: [] })
      if (back) list.push({ slot: 'nutrition', key: `example-${p.id}-back`, name: fixture.back, width: 900, height: 1200, kb: 0, brightness: 128, warnings: [] })
      d.images = list
    }
    saveDraft(d)
    navigate('/scan/review')
  }

  const demoQuery = params.get('demo')
  const existing = images.length > 0

  return (
    <div className="stack stack--lg">
      <Notice tone="sand">商品照片仅用于本次识别，进入下一步会自动转录并填入字段，不保留原始照片；商家码会直接打开商家公示页。</Notice>

      <header className="stack stack--sm">
        <Steps steps={['拍商品或商家码', '确认信息', '看核验结果']} current={0} />
        <div className="scan-head">
          <div className="scan-head__mascot" aria-hidden="true">
            <Mascot pose="card" size={84} />
          </div>
          <h1>
            拍商品，
            <br className="br-sm" />
            或者拍商家码
          </h1>
        </div>
        <p className="lead">两条路一样直接：拍商品包装会自动识别配料与营养表；拍商家公示码会直接打开公示页，查看配料、营养与逐条比对。</p>
      </header>

      {error ? (
        <Notice tone="ochre">
          <span>{error}</span>
        </Notice>
      ) : null}

      <section className="scan-paths" aria-label="选择核验方式">
        <article className="scan-path scan-path--goods">
          <span className="scan-path__icon" aria-hidden="true">
            <FeatureIcon name="camera" size={28} />
          </span>
          <div className="scan-path__body">
            <span className="scan-path__kicker">拍商品</span>
            <h2>拍商品包装</h2>
            <p>拍正面、配料表和营养成分表，自动识别并填入字段。</p>
          </div>
          <button
            type="button"
            className="btn btn--primary scan-path__cta"
            onClick={() => {
              const nextSlot = SLOTS.find((s) => !images.some((i) => i.slot === s.slot))?.slot ?? 'front'
              inputs.current[nextSlot]?.click()
            }}
          >
            <FeatureIcon name="camera" size={16} />
            上传商品照片
          </button>
        </article>

        <Link to="/scan/barcode?mode=qr" className="scan-path scan-path--merchant">
          <span className="scan-path__icon" aria-hidden="true">
            <FeatureIcon name="qr" size={28} />
          </span>
          <div className="scan-path__body">
            <span className="scan-path__kicker">拍商家码</span>
            <h2>拍商家公示码</h2>
            <p>对准商家公示牌、桌贴或货架上的二维码，直接看公示与同源结论。</p>
          </div>
          <span className="btn btn--primary scan-path__cta">
            <FeatureIcon name="qr" size={16} />
            去拍商家码
          </span>
        </Link>
      </section>

      <section id="scan-goods" aria-label="拍商品标签">
        <div className="row row--between" style={{ marginBottom: 10, alignItems: 'baseline' }}>
          <h2 className="card__title">拍商品标签</h2>
          <span className="tiny">拍一张正面也可以；进入下一步自动识别</span>
        </div>
        <div className="slots">
          {SLOTS.map((s) => {
            const img = images.find((i) => i.slot === s.slot)
            const thumb = img ? thumbs[img.key] : undefined
            return (
              <div key={s.slot} className="stack stack--sm">
                {img && thumb ? (
                  <div className="drop drop--filled">
                    <img src={thumb} alt={`${s.label}照片`} className="slots__img" />
                    <div className="photo__cap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span>
                        {s.label} · {img.kb ? `${img.kb} KB` : '示例图'}
                      </span>
                      <button type="button" className="link-btn" onClick={() => onRemove(s.slot)}>
                        移除
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="drop" onClick={() => inputs.current[s.slot]?.click()} disabled={busy === s.slot}>
                    <Icon name="image" size={26} />
                    <span className="drop__label">{busy === s.slot ? '正在处理…' : `上传${s.label}`}</span>
                    <span className="tiny">{s.hint}</span>
                  </button>
                )}
                <input
                  ref={(el) => {
                    inputs.current[s.slot] = el
                  }}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  aria-label={`选择${s.label}照片`}
                  onChange={(e) => onPick(s.slot, e.target.files?.[0])}
                />
                {img?.warnings.length ? (
                  <p className="tiny" style={{ color: 'var(--ochre)' }}>
                    {img.warnings.join('；')}
                  </p>
                ) : null}
              </div>
            )
          })}
        </div>
        <p className="tiny" style={{ marginTop: 10 }}>
          进入下一步会自动识别并填入，全程不需要手打；尺寸偏小或偏暗时只给提示，不阻断。
        </p>
      </section>

      <div className="btn-row">
        <button type="button" className="btn btn--primary" onClick={() => navigate('/scan/review')}>
          {existing ? '下一步：自动识别并填入' : '不拍照，直接手动录入'}
          <Icon name="arrow-right" size={18} />
        </button>
        <Link className="btn btn--ghost" to="/scan/barcode">
          扫商品条码
        </Link>
        <Link className="btn btn--ghost" to="/products">
          从档案库选
        </Link>
      </div>

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 92 }}>
            <Mascot pose="card" size={92} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            拍摄三件小事：光线够亮、镜头正对标签、把要核对的那一行拍全。
          </div>
        </div>
        <ul className="stack stack--sm" style={{ margin: '12px 0 0', paddingLeft: 18, fontSize: 'var(--fs-sm)' }}>
          <li>只拍正面也可以，配料与营养那一栏会显示“未提供”。</li>
          <li>反光时侧一点拍，不要开闪光。</li>
          <li>每一项都可以在下一步手动修改。</li>
        </ul>
      </Card>

      <Card className="stack stack--sm">
        <div className="row row--between">
          <h2 className="card__title">用社区上传档案体验</h2>
          <SourceBadge kind="provided" />
        </div>
        <p className="card__sub">选一件社区用户上传的真实包装，会自动带入标签字段并附上商品图与标签图，核对后直接看结论。</p>
        <div className="chiprow">
          {archiveProducts.slice(0, 6).map((p) => (
            <button key={p.id} type="button" className={`filter${demoQuery && p.id === demoQuery ? ' is-active' : ''}`} onClick={() => startExample(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
      </Card>
      {draftId ? (
        <Card className="card--flat row row--between">
          <span className="muted">有一份未完成的草稿，字段都还在。</span>
          <span className="row">
            <Link className="link-btn" to="/scan/review">
              继续
            </Link>
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                clearDraft()
                setImages([])
                setDraftId('')
              }}
            >
              清空
            </button>
          </span>
        </Card>
      ) : null}
    </div>
  )
}
