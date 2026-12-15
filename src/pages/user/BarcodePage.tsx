import '../../styles/u3.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { ArchiveCard } from '../../components/domain'
import { Card, Disclaimer, Field, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { basisText } from '../../lib/engine'
import { pushHistory } from '../../lib/models'
import { detectBarcodeSupport, extractMerchantCode, isValidBarcode, lookupBarcode, type BarcodeLookup } from '../../lib/barcode'
import { archiveProducts } from '../../lib/seed'

/**
 * 条码查询 `/scan/barcode`（09 §2.18）
 * 扫条码或输入条码：先匹配本地社区上传档案，再查 Open Food Facts 单条；条码回答“这是谁”，营养与声称仍按包装核对。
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
type BarcodeDetectorLike = { detect: (source: ImageBitmapSource) => Promise<DetectedBarcode[]> }
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike
const SCAN_FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e']

function getDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  return typeof w.BarcodeDetector === 'function' ? w.BarcodeDetector : null
}

export default function BarcodePage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const qrMode = params.get('mode') === 'qr'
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
  const codeFileRef = useRef<HTMLInputElement | null>(null)

  const applyScannedValue = (value: string): boolean => {
    const merchant = extractMerchantCode(value)
    if (merchant) {
      navigate(`/m?d=${encodeURIComponent(merchant)}`)
      return true
    }
    if (isValidBarcode(value)) {
      setCode(value)
      void searchCode(value)
      return true
    }
    return false
  }

  const searchCode = async (raw: string) => {
    const clean = raw.trim()
    if (!clean) {
      setSearchedCode('')
      setResult(null)
      setBadInput('')
      return
    }
    const merchant = extractMerchantCode(clean)
    if (merchant) {
      setBadInput('')
      setSearchedCode('')
      setResult(null)
      navigate(`/m?d=${encodeURIComponent(merchant)}`)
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
      setCameraError('这个浏览器不支持原生扫码识别（BarcodeDetector）。请用手机相机扫码打开链接，或在下方粘贴商家码链接 / 手动输入条码。')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('当前页面无法调用摄像头（需要 HTTPS 加密连接或浏览器不支持）。请粘贴商家码链接或手动输入条码。')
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
      detector = new Ctor({ formats: SCAN_FORMATS })
    } catch {
      try {
        detector = new Ctor()
      } catch {
        setCameraError('这个浏览器不支持原生扫码识别；请粘贴商家码链接或手动输入条码。')
        stopCamera()
        return
      }
    }

    const tick = async () => {
      if (cancelled) return
      try {
        if (video.readyState >= 2) {
          const codes = await detector.detect(video)
          const hit = codes.find((c) => typeof c.rawValue === 'string' && (extractMerchantCode(c.rawValue) || isValidBarcode(c.rawValue)))
          if (hit?.rawValue) {
            cancelled = true
            const value = hit.rawValue.trim()
            stopCamera()
            if (!applyScannedValue(value)) {
              setCameraError('识别到的内容不是商家码或商品条码，可以换个角度再试，或手动输入。')
            }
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

  const handleCodeFile = async (file?: File) => {
    if (!file) return
    setCameraError('')
    const Ctor = getDetectorCtor()
    if (!Ctor) {
      setCameraError('当前浏览器不支持从图片里识别二维码，可以打开摄像头扫码，或在下方粘贴商家码链接 / 输入条码。')
      return
    }
    try {
      const bitmap = await createImageBitmap(file)
      let detector: BarcodeDetectorLike
      try {
        detector = new Ctor({ formats: SCAN_FORMATS })
      } catch {
        detector = new Ctor()
      }
      const codes = await detector.detect(bitmap)
      bitmap.close?.()
      const hit = codes.find((c) => typeof c.rawValue === 'string' && (extractMerchantCode(c.rawValue) || isValidBarcode(c.rawValue)))
      if (!hit?.rawValue) {
        setCameraError('这张图片里没有读到商家码或条码，换一张清晰的图片，或手动输入。')
        return
      }
      if (!applyScannedValue(hit.rawValue.trim())) {
        setCameraError('这张图片里的码暂时用不了，可以换一张或手动输入。')
      }
    } catch {
      setCameraError('这张图片读不了，换一张试试，或手动输入。')
    } finally {
      if (codeFileRef.current) codeFileRef.current.value = ''
    }
  }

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
        eyebrow={qrMode ? '商家码' : '扫码'}
        title={qrMode ? '拍商家公示码' : '扫商家码 / 条码'}
        lead={
          qrMode
            ? '对准商家公示牌、桌贴或货架上的二维码，直接打开商家公示页，看配料、营养与同源比对结论。'
            : '拍商家公示码直接看公示与同源结论；也可以扫商品条码，先查本地档案，再查 Open Food Facts。'
        }
      />

      <Notice tone="sand">
        {qrMode
          ? '商家公示码记录的是商家生成时的标签快照，打开后会按平台同一套规则重新比对；也可以上传二维码图片，或粘贴 /m?d=… 链接。'
          : '拍商家码直接打开公示页；扫商品条码先在本地档案匹配，未命中时查询 Open Food Facts 单条数据（ODbL 许可）。'}
      </Notice>

      <Card className="card--sunken">
        <MascotNote
          pose="question"
          text={
            qrMode
              ? '商家码里装着配料、营养与声称自查；打开后我按同一套规则替你重新判一遍。'
              : '商家码带你看公示与同源结论；商品条码回答“这是谁”，营养与声称仍按包装核对。'
          }
        />
      </Card>

      <Section title={qrMode ? '拍商家公示码' : '扫码 / 拍商家码'} sub="打开摄像头同时识别商家码和商品条码；也可以上传码图片">
        {cameraOpen ? (
          <div className="stack stack--sm">
            <div className="u3-view u3-view--live">
              <video ref={videoRef} className="u3-view__video" muted playsInline aria-label="商家码或条码扫描取景" />
            </div>
            <p className="tiny">把商家码或商品条码放进取景框，识别到会自动打开公示页或查询条码。</p>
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
            <strong>{qrMode ? '对准商家公示码拍一下' : '拍商家码，或扫商品条码'}</strong>
            <span className="tiny">点击“打开摄像头扫码”才会申请权限；也可以上传截图或照片里的码，或直接把链接粘贴到下方。</span>
            <div className="btn-row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn--primary btn--sm" onClick={() => void startCamera()}>
                <Icon name="scan" size={16} />
                打开摄像头扫码
              </button>
              <button type="button" className="btn btn--soft btn--sm" onClick={() => codeFileRef.current?.click()}>
                <Icon name="image" size={16} />
                上传码图片
              </button>
              <Link className="btn btn--ghost btn--sm" to="/m?d=demo-1">
                看公示页示例
              </Link>
            </div>
            <input
              ref={codeFileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              aria-label="上传商家公示码或商品条码图片"
              onChange={(e) => void handleCodeFile(e.target.files?.[0])}
            />
          </div>
        )}
        {cameraError ? <Notice tone="ochre">{cameraError}</Notice> : null}
      </Section>

      <Section title="手动输入" sub="输入 8–14 位商品条码，或粘贴 /m?d=… 商家码链接">
        <Card className="stack">
          <Field label="条码 / 商家码链接" htmlFor="bc-code" hint="商品条码为 8–14 位数字；商家码可粘贴完整链接或 /m?d=…">
            <input
              id="bc-code"
              className="input"
              inputMode="text"
              value={code}
              placeholder="如：6901234567892，或 /m?d=..."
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
              {busy ? '查询中…' : '查询 / 打开'}
              <Icon name="arrow-right" size={16} />
            </button>
            <Link className="btn btn--soft btn--sm" to="/scan">
              <Icon name="scan" size={16} />
              回拍照核验
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/scan/review">
              手动录入标签
            </Link>
          </div>

          {badInput ? (
            <ErrorState
              title="这不是有效的条码或商家码链接"
              text="商品条码应为 8–14 位纯数字；商家码可粘贴 /m?d=… 链接，或回到上一步用摄像头/图片识别。"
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
                title="Open Food Facts 暂未收录这件商品"
                text="Open Food Facts 对中国大陆商品覆盖较低。条码用于识别商品身份，配料表与营养成分表仍以包装为准。"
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
            title="还没有扫码或输入"
            text="拍商家码直接看公示与同源结论；扫商品条码或输入 8–14 位条码查询身份。也可以打开摄像头或上传码图片。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/scan">
                去拍照核验
              </Link>
            }
          />
        </Card>
      ) : null}

      <Section title="也可以直接看档案" sub="从社区用户上传的真实商品开始">
        <div className="stack stack--sm">
          {archiveProducts.slice(0, 3).map((p) => (
            <ArchiveCard key={p.id} product={p} no={p.no} to={`/products/${p.id}`} claimCount={p.claims.length} />
          ))}
          <p className="tiny">
            档案来自社区用户上传并按图转录 <SourceBadge kind="provided" />
          </p>
        </div>
      </Section>

      <Section title="条码查询说明" sub="拍照、手动录入、查条码都能到同一个结果页">
        <Card className="stack stack--sm">
          <p className="muted">本地档案优先：当前社区上传的 45 组档案暂未收录可用条码，命中时直接使用本地数据。</p>
          <p className="muted">
            Open Food Facts 单条查询：按当前条码查询一次，不批量抓取；数据 ODbL 许可、志愿者贡献，可能缺失或过时，字段缺失不补 0。
          </p>
          <p className="muted">条码回答“这是谁”；营养与声称仍按包装标示值与本工具规则比对。</p>
          <p className="muted">未命中时可以拍照录入、手动录入标签，或扫商家公示码看同源结论。</p>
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
