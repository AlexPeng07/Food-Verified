import type { ReactNode } from 'react'
import { Mascot, type MascotPose } from './Mascot'
import { Icon } from './Icons'

/**
 * 空 / 错 / 加载状态 —— 依据 design/theme/v2/empty-states.jpg 重绘为矢量
 * 纸箱探头、举白卡、空白板、空货架、空画框、碎放大镜。
 */

export type EmptyKind = 'box' | 'card' | 'board' | 'shelf' | 'frame' | 'broken'

const INK = '#1F2420'
const PAPER = '#FFFDF8'
const SUNKEN = '#F2EBDD'
const DEEP = '#EBE2D0'
const SAND = '#EFE3CB'
const OCHRE = '#A65A3A'
const BROWN = '#7A5230'
const S = { stroke: INK, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function Box({ style }: { style: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 240 120" aria-hidden="true" style={{ position: 'absolute', width: 240, height: 120, ...style }}>
      <path d="M40 48L14 26L62 14L88 34Z" fill={SUNKEN} {...S} />
      <path d="M200 48L226 26L178 14L152 34Z" fill={SUNKEN} {...S} />
      <path d="M40 48H200V104C200 108 197 111 193 111H47C43 111 40 108 40 104Z" fill={PAPER} {...S} />
      <path d="M40 48L88 34H152L200 48" fill="none" {...S} />
      <rect x={104} y={48} width={32} height={63} fill={SAND} {...S} />
      <path d="M62 74H92M148 74H178" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" opacity={0.3} />
    </svg>
  )
}

function Board({ style }: { style: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 130 150" aria-hidden="true" style={{ position: 'absolute', width: 130, height: 150, ...style }}>
      <path d="M22 138L40 100M108 138L90 100" fill="none" {...S} />
      <rect x={14} y={14} width={102} height={84} rx={6} fill={PAPER} {...S} />
      <rect x={22} y={22} width={86} height={68} rx={3} fill={SUNKEN} stroke={INK} strokeWidth={1.2} strokeDasharray="4 4" />
      <path d="M40 104H90" fill="none" {...S} />
    </svg>
  )
}

function Shelf({ style }: { style: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 150 170" aria-hidden="true" style={{ position: 'absolute', width: 150, height: 170, ...style }}>
      <rect x={10} y={12} width={130} height={150} rx={4} fill={SUNKEN} {...S} />
      <path d="M10 60H140M10 108H140" fill="none" {...S} />
      <rect x={10} y={60} width={130} height={8} fill={DEEP} {...S} />
      <rect x={10} y={108} width={130} height={8} fill={DEEP} {...S} />
      <path d="M28 30H48M28 40H40M74 78H104M74 88H92M30 128H60" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" opacity={0.22} />
    </svg>
  )
}

function Frame({ style }: { style: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 220 170" aria-hidden="true" style={{ position: 'absolute', width: 220, height: 170, ...style }}>
      <rect x={14} y={14} width={192} height={142} rx={6} fill={SAND} {...S} />
      <rect x={28} y={28} width={164} height={114} rx={3} fill={PAPER} {...S} />
      <path d="M28 28L192 142M192 28L28 142" fill="none" stroke={INK} strokeWidth={1.2} strokeDasharray="5 6" opacity={0.25} />
    </svg>
  )
}

function BrokenGlass({ style }: { style: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" style={{ position: 'absolute', width: 120, height: 120, ...style }}>
      <circle cx={52} cy={50} r={34} fill={PAPER} {...S} />
      <path d="M52 16L46 40L60 52L44 66L52 84" fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <path d="M46 40L30 44M60 52L78 48M44 66L28 70" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      <path d="M76 76L98 98" stroke={INK} strokeWidth={9} strokeLinecap="round" />
      <path d="M76 76L98 98" stroke={BROWN} strokeWidth={5} strokeLinecap="round" />
      <path d="M12 92L22 86L20 98Z" fill={PAPER} {...S} />
      <path d="M96 20L108 16L104 28Z" fill={PAPER} {...S} />
      <path d="M104 40L114 38L110 48Z" fill={PAPER} {...S} />
      <g transform="translate(86 6)">
        <path d="M14 2L27 25H1Z" fill={SAND} {...S} />
        <path d="M14 10V17" fill="none" stroke={OCHRE} strokeWidth={2.6} strokeLinecap="round" />
        <circle cx={14} cy={21} r={1.4} fill={OCHRE} />
      </g>
    </svg>
  )
}

export function EmptyArt({ kind, width = 200 }: { kind: EmptyKind; width?: number }) {
  const base: React.CSSProperties = { position: 'relative', width, height: Math.round(width * 0.75), margin: '0 auto', maxWidth: '100%' }
  const scale = width / 240

  const mascot = (pose: MascotPose, style: React.CSSProperties, size: number) => (
    <div style={{ position: 'absolute', ...style }}>
      <Mascot pose={pose} size={size} />
    </div>
  )

  const propStyle = (x: number, y: number): React.CSSProperties => ({
    left: Math.round(x * scale),
    bottom: Math.round(y * scale),
    transform: `scale(${scale})`,
    transformOrigin: 'left bottom',
  })

  switch (kind) {
    case 'box':
      return (
        <div style={base} role="img" aria-label="小据从纸箱里探头的插画">
          {mascot('stand', { left: '50%', top: 0, transform: 'translateX(-50%)', width: width * 0.52 }, Math.round(width * 0.52))}
          <Box style={propStyle(0, 0)} />
        </div>
      )
    case 'card':
      return (
        <div style={base} role="img" aria-label="小据举着空白卡片的插画">
          {mascot('card', { left: '50%', top: '4%', transform: 'translateX(-50%)', width: width * 0.6 }, Math.round(width * 0.6))}
        </div>
      )
    case 'board':
      return (
        <div style={base} role="img" aria-label="小据站在空白板旁的插画">
          <Board style={propStyle(104, 0)} />
          {mascot('magnifier', { left: 6, bottom: 0, width: width * 0.5 }, Math.round(width * 0.5))}
        </div>
      )
    case 'shelf':
      return (
        <div style={base} role="img" aria-label="小据在空货架旁的插画">
          <Shelf style={propStyle(0, 0)} />
          {mascot('magnifier', { right: 2, bottom: 0, width: width * 0.5 }, Math.round(width * 0.5))}
        </div>
      )
    case 'frame':
      return (
        <div style={base} role="img" aria-label="小据在空画框前的插画">
          <Frame style={propStyle(10, 0)} />
          {mascot('wave', { left: '50%', bottom: 0, transform: 'translateX(-50%)', width: width * 0.5, zIndex: 1 }, Math.round(width * 0.5))}
        </div>
      )
    case 'broken':
    default:
      return (
        <div style={base} role="img" aria-label="小据与碎裂放大镜的插画">
          {mascot('question', { left: 0, bottom: 0, width: width * 0.52 }, Math.round(width * 0.52))}
          <BrokenGlass style={propStyle(116, 6)} />
        </div>
      )
  }
}

export function EmptyState({
  art,
  title,
  text,
  actions,
}: {
  art: EmptyKind
  title: string
  text?: string
  actions?: ReactNode
}) {
  return (
    <div className="state">
      <div className="state__art">
        <EmptyArt kind={art} />
      </div>
      <div className="state__title">{title}</div>
      {text ? <p className="state__text">{text}</p> : null}
      {actions ? <div className="state__actions">{actions}</div> : null}
    </div>
  )
}

export function ErrorState({
  title,
  text,
  onRetry,
  retryLabel = '重试',
  detail,
  actions,
}: {
  title: string
  text?: string
  onRetry?: () => void
  retryLabel?: string
  detail?: string
  actions?: ReactNode
}) {
  return (
    <div className="state">
      <div className="state__art">
        <EmptyArt kind="broken" />
      </div>
      <div className="state__title">{title}</div>
      {text ? <p className="state__text">{text}</p> : null}
      <div className="state__actions">
        {onRetry ? (
          <button type="button" className="btn btn--primary btn--sm" onClick={onRetry}>
            <Icon name="refresh" size={18} />
            {retryLabel}
          </button>
        ) : null}
        {actions}
      </div>
      {detail ? (
        <details className="detail-box">
          <summary>技术细节</summary>
          <p style={{ marginTop: 6, wordBreak: 'break-word' }}>{detail}</p>
        </details>
      ) : null}
    </div>
  )
}

export function Skeleton({ h = 16, w = '100%', r = 8 }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card" aria-busy="true" aria-live="polite">
      <Skeleton h={20} w="56%" />
      <div className="stack stack--sm" style={{ marginTop: 14 }}>
        {Array.from({ length: lines }).map((_, i) => (
          <Skeleton key={i} h={14} w={i === lines - 1 ? '62%' : '100%'} />
        ))}
      </div>
    </div>
  )
}
