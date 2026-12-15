import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { FeatureIcon, Icon, type FeatureIconName } from './Icons'
import { toast } from './Toast'
import { COPY } from '../lib/copy'

/* ============ 容器 ============ */

export function Card({
  children,
  className = '',
  tape,
  fold,
  as: Tag = 'div',
  ...rest
}: {
  children: ReactNode
  className?: string
  tape?: 'center' | 'left' | 'right'
  fold?: boolean
  as?: 'div' | 'section' | 'article' | 'li'
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={`card${fold ? ' fold' : ''}${className ? ` ${className}` : ''}`} {...rest}>
      {tape ? <span className={`tape${tape === 'center' ? '' : ` tape--${tape}`}`} aria-hidden="true" /> : null}
      {children}
    </Tag>
  )
}

export function Section({
  title,
  sub,
  more,
  moreTo,
  children,
  id,
}: {
  title: string
  sub?: string
  more?: string
  moreTo?: string
  children: ReactNode
  id?: string
}) {
  return (
    <section className="section" id={id}>
      <div className="section__head">
        <div>
          <h2 className="section__title">{title}</h2>
          {sub ? <p className="section__sub">{sub}</p> : null}
        </div>
        {more && moreTo ? (
          <Link className="section__more" to={moreTo}>
            {more}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  )
}

export function PageHead({
  eyebrow,
  title,
  lead,
  right,
}: {
  eyebrow?: string
  title: string
  lead?: string
  right?: ReactNode
}) {
  return (
    <header className="stack stack--sm" style={{ marginBottom: 'var(--sp-5)' }}>
      {eyebrow ? (
        <span className="tag tag--moss" style={{ alignSelf: 'flex-start' }}>
          {eyebrow}
        </span>
      ) : null}
      <div className="row row--between" style={{ alignItems: 'flex-end' }}>
        <h1 style={{ fontSize: 'var(--fs-h1)' }}>{title}</h1>
        {right}
      </div>
      {lead ? <p className="lead">{lead}</p> : null}
    </header>
  )
}

/* ============ 来源角标 ============ */

export type SourceKind = 'photo' | 'provided' | 'off' | 'demo' | 'synthetic' | 'crowd' | 'ref' | 'merchant'

const SOURCE_META: Record<SourceKind, { label: string; tip: string }> = {
  photo: { label: '实拍', tip: '由用户或平台拍摄的包装照片' },
  provided: { label: '社区上传', tip: '商品图与标签图由社区用户 我爱吃吃 上传，平台按图转录' },
  off: { label: 'OFF', tip: '来自 Open Food Facts（ODbL 署名）' },
  demo: { label: '示例', tip: COPY.demoNote },
  synthetic: { label: '合成', tip: '合成标签图，用于对照查看' },
  crowd: { label: '众包', tip: '用户补充的标签信息' },
  ref: { label: '参考值', tip: '参考值，供日常对照' },
  merchant: { label: '商家自述', tip: COPY.merchantSelf },
}

export function SourceBadge({ kind, label }: { kind: SourceKind; label?: string }) {
  const meta = SOURCE_META[kind]
  return (
    <span className={`src src--${kind}`} title={meta.tip}>
      {label ?? meta.label}
    </span>
  )
}

/* ============ 免责与提示 ============ */

/** 对外展示以来源角标与页脚定位为主，页面内不再重复免责声明 */
export function Disclaimer(_props: { kind?: 'user' | 'merchant' | 'public'; className?: string }) {
  return null
}

export function Notice({ children, tone = 'sand' }: { children: ReactNode; tone?: 'sand' | 'moss' | 'ochre' }) {
  return (
    <div className={`notice${tone === 'sand' ? '' : ` notice--${tone}`}`} role="status">
      <Icon name="info" size={18} />
      <span>{children}</span>
    </div>
  )
}

/* ============ 功能卡 ============ */

export function BigCard({
  to,
  icon,
  title,
  text,
  action,
  badge,
  tone = 'plain',
}: {
  to: string
  icon: FeatureIconName
  title: string
  text: string
  action: string
  badge?: string
  tone?: 'plain' | 'moss'
}) {
  return (
    <Link
      to={to}
      className={`bigcard${tone === 'moss' ? ' bigcard--moss' : ''}`}
      onClick={() => toast(`正在打开「${title}」`, { tone: 'sand', duration: 1800 })}
    >
      <span className="bigcard__top">
        <span className="bigcard__icon">
          <FeatureIcon name={icon} size={tone === 'moss' ? 40 : 36} />
        </span>
        {badge ? <span className="tag tag--stone">{badge}</span> : null}
      </span>
      <span className="bigcard__title">{title}</span>
      <span className="bigcard__text">{text}</span>
      <span className="bigcard__action">
        {action}
        <Icon name="arrow-right" size={18} />
      </span>
    </Link>
  )
}

export function FunctionCard({
  to,
  icon,
  title,
  hint,
}: {
  to: string
  icon: FeatureIconName
  title: string
  hint?: string
}) {
  return (
    <Link
      to={to}
      className="fcard"
      onClick={() => {
        // 首次进入由 ToolGuideHost 弹出使用引导；已看过引导时用轻提示说明即将打开的功能
        try {
          const seen = window.localStorage.getItem(`food-verified:guide:tool:v1:${to}`) === 'true'
          const off = window.localStorage.getItem('food-verified:guide:tool:off') === 'true'
          if (seen || off) {
            toast(`正在打开「${title}」${hint ? ` · ${hint}` : ''}`, { tone: 'sand', duration: 1800 })
          }
        } catch {
          /* ignore */
        }
      }}
    >
      <FeatureIcon name={icon} size={36} />
      <span className="fcard__title">{title}</span>
      {hint ? <span className="fcard__hint">{hint}</span> : null}
    </Link>
  )
}

/* ============ 表单小件 ============ */

export function Field({
  label,
  hint,
  error,
  badge,
  children,
  htmlFor,
}: {
  label: string
  hint?: string
  error?: string
  badge?: ReactNode
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={htmlFor}>
        <span>{label}</span>
        {badge}
      </label>
      {children}
      {hint && !error ? <span className="field__hint">{hint}</span> : null}
      {error ? <span className="field__error">{error}</span> : null}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  ariaLabel?: string
}) {
  return (
    <div className="seg" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="seg__item"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T
  options: { value: T; label: string; to?: string }[]
  onChange?: (v: T) => void
  ariaLabel?: string
}) {
  return (
    <div className="tabs" role="tablist" aria-label={ariaLabel}>
      {options.map((o) =>
        o.to ? (
          <Link key={o.value} to={o.to} className="tabs__item" role="tab" aria-selected={value === o.value}>
            {o.label}
          </Link>
        ) : (
          <button
            key={o.value}
            type="button"
            role="tab"
            className="tabs__item"
            aria-selected={value === o.value}
            onClick={() => onChange?.(o.value)}
          >
            {o.label}
          </button>
        ),
      )}
    </div>
  )
}

export function SearchBar({
  value,
  onChange,
  placeholder,
  onSubmit,
  ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  onSubmit?: () => void
  ariaLabel?: string
}) {
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit?.()
      }}
    >
      <Icon name="search" size={20} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
      />
      {value ? (
        <button type="button" className="link-btn" onClick={() => onChange('')} aria-label="清空搜索">
          清空
        </button>
      ) : null}
    </form>
  )
}

export function Filters<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  ariaLabel?: string
}) {
  return (
    <div className="filters" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button key={o.value} type="button" className="filter" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button type="button" className="switch" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}>
      <span className="switch__track" aria-hidden="true" />
      <span>{label}</span>
    </button>
  )
}

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="steps" aria-label="步骤">
      {steps.map((s, i) => (
        <span key={s} className={`steps__dot${i <= current ? ' is-on' : ''}`}>
          <span className="steps__num">{i + 1}</span>
          {s}
          {i < steps.length - 1 ? <span className="steps__line" aria-hidden="true" /> : null}
        </span>
      ))}
    </div>
  )
}

/* ============ 进度 ============ */

export function ProgressRing({ value, size = 72, label }: { value: number; size?: number; label?: string }) {
  const r = (size - 12) / 2
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, value))
  const dash = (c * pct) / 100
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `进度 ${pct}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EBE2D0" strokeWidth={8} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="#4F6B4A"
        strokeWidth={8}
        strokeLinecap="round"
        strokeDasharray={`${dash} ${c - dash}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.24} fontWeight={700} fill="#1F2420" style={{ fontFamily: 'var(--font-mono)' }}>
        {pct}%
      </text>
    </svg>
  )
}

export function Bar({ value, mark, label }: { value: number; mark?: number; label?: string }) {
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div className="bar" role="img" aria-label={label ?? `占比 ${pct}%`}>
      <div className="bar__fill" style={{ width: `${pct}%` }} />
      {mark !== undefined ? <span className="bar__mark" style={{ left: `${Math.max(0, Math.min(100, mark))}%` }} /> : null}
    </div>
  )
}

/* ============ 二维码 ============ */

export function QrCode({
  value,
  size = 220,
  downloadName,
  caption,
}: {
  value: string
  size?: number
  downloadName?: string
  caption?: string
}) {
  const [url, setUrl] = useState<string>('')
  const [error, setError] = useState<string>('')

  useEffect(() => {
    let alive = true
    QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1F2420', light: '#FFFDF8' } })
      .then((u) => {
        if (alive) {
          setUrl(u)
          setError('')
        }
      })
      .catch(() => {
        if (alive) setError('二维码生成失败，请重试')
      })
    return () => {
      alive = false
    }
  }, [value, size])

  if (error) {
    return (
      <div className="qr">
        <p className="state__text">{error}</p>
      </div>
    )
  }

  return (
    <div className="qr">
      {url ? <img src={url} alt="公示页二维码" width={size} height={size} /> : <div className="skeleton" style={{ width: size, height: size }} />}
      {caption ? <span className="tiny">{caption}</span> : null}
      {downloadName && url ? (
        <a className="btn btn--sm btn--soft" href={url} download={downloadName}>
          <Icon name="download" size={18} />
          下载 PNG
        </a>
      ) : null}
    </div>
  )
}

/* ============ 小件 ============ */

export function KV({ items }: { items: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="kv">
      {items.map((it) => (
        <div key={it.k} style={{ display: 'contents' }}>
          <dt>{it.k}</dt>
          <dd>{it.v}</dd>
        </div>
      ))}
    </dl>
  )
}

export function useCopy() {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }
  return { copied, copy }
}

/* ============ 大字模式（15 §11） ============ */

const LARGE_TEXT_KEY = 'food-verified:large-text'

export function useLargeText(): [boolean, () => void] {
  const [on, setOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LARGE_TEXT_KEY) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    document.documentElement.dataset.largeText = on ? 'true' : 'false'
    try {
      localStorage.setItem(LARGE_TEXT_KEY, on ? '1' : '0')
    } catch {
      /* 存储不可用时只在本次会话生效 */
    }
  }, [on])

  return [on, () => setOn((v) => !v)]
}

export function LargeTextToggle({ compact = false }: { compact?: boolean }) {
  const [on, toggle] = useLargeText()
  return (
    <button type="button" className={compact ? 'link-btn' : 'switch'} role="switch" aria-checked={on} onClick={toggle} title="放大正文与按钮文字">
      {compact ? null : <span className="switch__track" aria-hidden="true" />}
      <span>{on ? '大字模式：开' : '大字模式'}</span>
    </button>
  )
}
