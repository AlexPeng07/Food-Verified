import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icons'
import { mascotReact, mascotReactionForToast } from '../lib/mascotBus'

export type ToastTone = 'moss' | 'ochre' | 'sand'

interface ToastItem {
  id: number
  text: string
  tone: ToastTone
  actionLabel?: string
  actionTo?: string
}

type Listener = (item: ToastItem) => void

let seq = 0
const listeners = new Set<Listener>()

/** 全局轻提示：任何写入/保存/添加操作都可以调用，让用户立刻看到结果 */
export function toast(
  text: string,
  opts: { tone?: ToastTone; actionLabel?: string; actionTo?: string; duration?: number } = {},
): void {
  if (typeof window === 'undefined') return
  const clean = text.trim()
  if (!clean) return
  const item: ToastItem = {
    id: ++seq,
    text: clean,
    tone: opts.tone ?? 'moss',
    actionLabel: opts.actionLabel,
    actionTo: opts.actionTo,
  }
  const duration = opts.duration ?? 4200
  listeners.forEach((l) => l(item))
  mascotReact(mascotReactionForToast(clean, item.tone))
  window.setTimeout(() => {
    listeners.forEach((l) => l({ ...item, id: -item.id }))
  }, duration)
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => {
    const on: Listener = (item) => {
      if (item.id < 0) {
        const target = -item.id
        setItems((prev) => prev.filter((i) => i.id !== target))
        return
      }
      setItems((prev) => [...prev.filter((i) => i.text !== item.text), item].slice(-4))
    }
    listeners.add(on)
    return () => {
      listeners.delete(on)
    }
  }, [])

  if (!items.length) return null

  return (
    <div className="toast-host" role="status" aria-live="polite">
      {items.map((it) => (
        <div key={it.id} className={`toast toast--${it.tone}`}>
          <span className="toast__text">{it.text}</span>
          {it.actionLabel && it.actionTo ? (
            <Link className="toast__action" to={it.actionTo} onClick={() => setItems((prev) => prev.filter((i) => i.id !== it.id))}>
              {it.actionLabel}
            </Link>
          ) : null}
          <button
            type="button"
            className="toast__close"
            aria-label="关闭提示"
            onClick={() => setItems((prev) => prev.filter((i) => i.id !== it.id))}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
