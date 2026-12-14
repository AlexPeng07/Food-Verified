import '../../styles/u3.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { ArchiveCard } from '../../components/domain'
import { Card, Disclaimer, Field, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { basisText } from '../../lib/engine'
import { pushHistory } from '../../lib/models'
import { detectBarcodeSupport, isValidBarcode, lookupBarcode, type BarcodeLookup } from '../../lib/barcode'
import { demoProducts } from '../../lib/seed'

/**
 * 条码查询 `/scan/barcode`（09 §2.18）
 * 扫条码或输入条码：先匹配本地用户提供档案，再查 Open Food Facts 单条；条码只回答“这是谁”，不做判定。
 * 摄像头识别使用浏览器原生 BarcodeDetector，用户点击后才申请权限；不支持或不授权时保留手动输入。
 */

const BAR_HEIGHTS = [22, 34, 18, 40, 26, 14, 36, 30, 20, 44, 16, 28, 38, 24, 32, 18, 42, 26, 20, 34, 16, 30]

const NUTRI_SHOW: { key: string; label: string; unit: string }[] = [
  { key: 'energyKcal', label: '能量', unit: 'kcal' },
  { key: 'protein', label: '蛋白质', unit: 'g' },
  { key: 'fat', label: '脂肪', unit: 'g' },
  { key: 'saturatedFat', label: '饱和脂肪', unit: 'g' },
  { key: 'transFat', label: '反式脂肪', unit: 'g' },
  { key: 'carb', label: '碳水化合物', unit: 'g' },
  { key: 'sugar', label: '糖', unit: 'g' },
  { key: 'fiber', label: '膳食纤维', unit: 'g' },
  { key: 'sodium', label: '钠', unit: 'mg' },
  { key: 'cholesterol', label: '胆固醇', unit: 'mg' },
]

const LOOKUP_ERROR: Record<string, string> = {
  bad_code: '条码应为 8–14 位纯数字。请照包装上印的数字重输。',
  rate_limited: '查询太频繁了，请等一分钟再试。',
  offline: '网络不可用，条码查询没发出去。可以稍后重试，或拍照核验。',
  timeout: '查询超时了。可以重试，或拍照核验。',
  upstream: 'Open Food Facts 暂时连不上（可能超时或被限流）。可以稍后重试，或拍照核验。',
  failed: '这次查询没成功。可以重试，或拍照核验。',
}

function fmtNutri(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)
}

type DetectedBarcode = { rawValue?: string }
type BarcodeDetectorLike = { detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]> }
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike

function getDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  return typeof w.BarcodeDetector === 'function' ? w.BarcodeDetector : null
}

export default function BarcodePage() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [searchedCode, setSearchedCode] = useState('')
  const [badInput, setBadInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<BarcodeLookup | null>(null)

  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const scanTimerRef = useRef<number | null>(null)

  const searchCode = async (raw: string) => {
    const clean = raw.trim()
    if (!clean) {
      setSearchedCode('')
      setResult(null)
      setBadInput('')
      return
    }
    if (!isValidBarcode(clean)) {
      setSearchedCode('')
      setResult(null)
      setBadInput(clean)
      return
    }
    setBadInput('')
    setSearchedCode(clean)
    setBusy(true)
    setResult(null)
    try {
      const res = await lookupBarcode(clean)
      setResult(res)
    } catch {
      setResult({ ok: false, reason: 'failed' })
    } finally {
      setBusy(false)
    }
  }

  const stopCamera = () => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current)
      scanTimerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    setCameraOpen(false)
  }

  const startCamera = async () => {
    setCameraError('')
    if (!detectBarcodeSupport() || !getDetectorCtor()) {
      setCameraError('这个浏览器不支持原生条码识别（BarcodeDetector）。请手动输入条码，或换用支持该功能的浏览器。')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('当前页面无法调用摄像头（需要 HTTPS 加密连接或浏览器不支持）。请手动输入条码。')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOpen(true)
    } catch (e) {
      const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : ''
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setCameraError('没有拿到摄像头权限。可以在浏览器地址栏允许摄像头后重试，或手动输入条码。')
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setCameraError('没有找到可用的摄像头。请手动输入条码。')
      } else {
        setCameraError('摄像头打开失败。请手动输入条码，或检查浏览器权限设置。')
      }
    }
  }

  /* 取景识别循环：仅在用户点击打开摄像头后运行，关闭/卸载时停止所有 track */
  useEffect(() => {
    if (!cameraOpen) return
    const video = videoRef.current
    const stream = streamRef.current
    const Ctor = getDetectorCtor()
    if (!video || !stream || !Ctor) return
    video.srcObject = stream
    const played = video.play()
    if (played && typeof played.catch === 'function') played.catch(() => undefined)

    let cancelled = false
    let detector: BarcodeDetectorLike
    try {
      detector = new Ctor({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
    } catch {
      try {
        detector = new Ctor()
      } catch {
        setCameraError('这个浏览器不支持原生条码识别；请手动输入条码。')
        stopCamera()
        return
      }
    }

    const tick = async () => {
      if (cancelled) return
      try {
        if (video.readyState >= 2) {
          const codes = await detector.detect(video)
          const hit = codes.find((c) => typeof c.rawValue === 'string' && isValidBarcode(c.rawValue))
          if (hit?.rawValue) {
            cancelled = true
            const value = hit.rawValue.trim()
            stopCamera()
            setCode(value)
            void searchCode(value)
            return
          }
        }
      } catch {
        /* 单帧识别失败不打断，继续下一次 */
      }
      if (!cancelled) {
        scanTimerRef.current = window.setTimeout(() => {
          void tick()
        }, 300)
      }
    }
    void tick()

    return () => {
      cancelled = true
      if (scanTimerRef.current !== null) {
        window.clearTimeout(scanTimerRef.current)
        scanTimerRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOpen])

  useEffect(() => {
    return () => {
      if (scanTimerRef.current !== null) window.clearTimeout(scanTimerRef.current)
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const nutrientRows = (() => {
    if (!result || !result.ok || !result.found) return [] as string[]
    const nut = result.product.nutrition as Record<string, number | null | undefined>
    const basis = basisText(result.product)
    const rows: string[] = []
    for (const item of NUTRI_SHOW) {
      const v = nut[item.key]
      if (typeof v === 'number' && Number.isFinite(v)) {
        rows.push(`${item.label} ${fmtNutri(v)} ${item.unit}（${basis}）`)
      }
    }
    return rows
  })()

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="条码"
        title="扫条码"
        lead="扫条码或输入条码：先在本地档案匹配，再查 Open Food Facts；条码只回答“这是谁”，营养仍以包装标注为准。"
      />

      <Notice tone="sand">
        本地用户提供档案里暂未收录可用条码，未命中时会查询 Open Food Facts 单条数据（ODbL 许可）。条码查询不保存、不批量抓取。
      </Notice>

      <Card className="card--sunken">
        <MascotNote pose="question" text="条码只告诉我它叫什么，不能代替配料表和营养表。拿到商品后，我还是按包装标示值与标准条件比对。" />
      </Card>

      <Section title="取景" sub="点击“打开摄像头”才会申请权限；不支持时请手动输入">
        {cameraOpen ? (
          <div className="stack stack--sm">
            <div className="u3-view u3-view--live">
              <video ref={videoRef} className="u3-view__video" muted playsInline aria-label="条码扫描取景" />
            </div>
            <p className="tiny">把条码放进取景框，识别到会自动填入并查询。</p>
            <div className="btn-row">
              <button type="button" className="btn btn--ghost btn--sm" onClick={stopCamera}>
                关闭摄像头
              </button>
            </div>
          </div>
        ) : (
          <div className="u3-view">
            <div className="u3-view__bars" aria-hidden="true">
              {BAR_HEIGHTS.map((h, i) => (
                <span key={i} style={{ height: h }} />
              ))}
            </div>
            <strong>用摄像头扫条码</strong>
            <span className="tiny">打开后才会申请摄像头权限；也可以直接用手机相机看条码，再在下面手动输入。</span>
            <button type="button" className="btn btn--soft btn--sm" onClick={() => void startCamera()}>
              <Icon name="scan" size={16} />
              打开摄像头
            </button>
          </div>
        )}
        {cameraError ? <Notice tone="ochre">{cameraError}</Notice> : null}
      </Section>

      <Section title="手动输入条码" sub="8–14 位数字；提交后先查本地档案，再查 Open Food Facts">
        <Card className="stack">
          <Field label="条码" htmlFor="bc-code" hint="常见为 8 位、12 位、13 位或 14 位数字">
            <input
              id="bc-code"
              className="input num"
              inputMode="numeric"
              value={code}
              placeholder="如：6901234567892"
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void searchCode(code)
                }
              }}
            />
          </Field>
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={() => void searchCode(code)}>
              {busy ? '查询中…' : '查询条码'}
              <Icon name="arrow-right" size={16} />
            </button>
            <Link className="btn btn--soft btn--sm" to="/scan">
              <Icon name="scan" size={16} />
              去拍照核验
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/scan/review">
              手动录入标签
            </Link>
          </div>

          {badInput ? (
            <ErrorState
              title="这不是一串条码数字"
              text="条码应为 8–14 位纯数字。请照包装上印的数字重输，或直接拍照核验。"
              onRetry={() => {
                setBadInput('')
                setCode('')
              }}
              retryLabel="重新输入"
              detail={`输入内容：${badInput}`}
            />
          ) : null}

          {busy && searchedCode ? (
            <Notice tone="sand">正在查询条码 {searchedCode}：先查本地档案，再查 Open Food Facts…</Notice>
          ) : null}

          {!busy && result?.ok && result.found ? (
            <Card className="card--flat stack stack--sm">
              <div className="row row--between">
                <span className="tiny">查询结果 · 条码 {searchedCode}</span>
                <span className="row" style={{ gap: 6 }}>
                  {result.via === 'local' ? <SourceBadge kind="provided" label="本地档案" /> : <SourceBadge kind="off" />}
                </span>
              </div>
              {result.image ? (
                <img
                  src={result.image}
                  alt={`${result.product.name} 包装图（Open Food Facts）`}
                  className="u3-bc-img"
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              ) : null}
              <h3 className="card__title">{result.product.name}</h3>
              <p className="muted">
                {[result.product.brand, result.product.spec].filter(Boolean).join(' · ') || '未提供品牌与规格'}
              </p>
              {nutrientRows.length ? (
                <div className="chiprow">
                  {nutrientRows.map((r) => (
                    <span className="tag tag--plain num" key={r}>
                      {r}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="tiny">未提供可用的营养成分数值（未补 0）。</p>
              )}
              {result.product.ingredientsText ? (
                <p className="muted">配料：{result.product.ingredientsText}</p>
              ) : (
                <p className="tiny">未提供配料表原文。</p>
              )}
              {result.via === 'off' ? <p className="tiny">{result.product.note}</p> : null}
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => {
                    pushHistory(result.product)
                    navigate(`/result/${result.product.id}`)
                  }}
                >
                  带着这件去核验
                  <Icon name="arrow-right" size={16} />
                </button>
                {result.via === 'off' ? (
                  <a
                    className="btn btn--ghost btn--sm"
                    href={`https://world.openfoodfacts.org/product/${encodeURIComponent(searchedCode)}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    查看原始来源
                  </a>
                ) : (
                  <Link className="btn btn--ghost btn--sm" to={`/products/${result.product.id}`}>
                    查看档案详情
                  </Link>
                )}
              </div>
            </Card>
          ) : null}

          {!busy && result?.ok && !result.found ? (
            <Card className="card--flat">
              <EmptyState
                art="frame"
                title="Open Food Facts 里没有这件商品"
                text="Open Food Facts 里没有这件商品（对中国大陆商品覆盖很低）。条码只能回答身份，不能替代配料表与营养成分表。"
                actions={
                  <>
                    <Link className="btn btn--primary btn--sm" to="/scan">
                      去拍照核验
                    </Link>
                    <Link className="btn btn--ghost btn--sm" to="/scan/review">
                      手动录入标签
                    </Link>
                  </>
                }
              />
            </Card>
          ) : null}

          {!busy && result && !result.ok ? (
            <div className="stack stack--sm">
              <Notice tone="ochre">{LOOKUP_ERROR[result.reason] || LOOKUP_ERROR.failed}</Notice>
              <div className="btn-row">
                <button type="button" className="btn btn--soft btn--sm" onClick={() => void searchCode(searchedCode || code)}>
                  重试查询
                </button>
                <Link className="btn btn--ghost btn--sm" to="/scan">
                  去拍照核验
                </Link>
              </div>
            </div>
          ) : null}
        </Card>
      </Section>

      {!searchedCode && !badInput && !busy ? (
        <Card>
          <EmptyState
            art="frame"
            title="还没有查询条码"
            text="输入 8–14 位条码，或打开摄像头扫一下。条码只回答“这是谁”，真正要核对的是包装上的配料表和营养成分表。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/scan">
                去拍照核验
              </Link>
            }
          />
        </Card>
      ) : null}

      <Section title="示例入口" sub="示例商品没有条码字段，只用来演示结果页长什么样">
        <div className="stack stack--sm">
          {demoProducts.slice(0, 3).map((p, i) => (
            <ArchiveCard key={p.id} product={p} no={`A-${1023 + i}`} to={`/result/${p.id}`} claimCount={p.claims.length} />
          ))}
          <p className="tiny">
            {COPY.demoNote} <SourceBadge kind="demo" />
          </p>
        </div>
      </Section>

      <Section title="条码能做什么、不能做什么" sub="三条路都能到同一个结果页">
        <Card className="stack stack--sm">
          <p className="muted">本地档案优先：当前用户提供的 30 组档案没有可用条码，命中时才使用本地数据。</p>
          <p className="muted">
            Open Food Facts 单条查询：只查当前条码一次，不批量抓取；数据 ODbL 许可、志愿者贡献，可能缺失或过时，字段缺失不补 0。
          </p>
          <p className="muted">条码只回答“这是谁”，不提供判定结论；营养与声称仍按包装标示值与本工具规则比对。</p>
          <p className="muted">未命中时可拍照核验、手动录入标签，或扫商家公示码看同源结论。</p>
          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to="/m?d=demo-1">
              看公示页示例
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/products">
              查档案库
            </Link>
          </div>
        </Card>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
