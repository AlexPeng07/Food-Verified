import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from './Icons'
import { Mascot, type MascotPose } from './Mascot'
import { readKV } from '../lib/store'
import { getTip, localTip, type TipPayload, type TipRole } from '../lib/tipService'
import '../styles/float-mascot.css'

const POSES: MascotPose[] = ['wave', 'card', 'write', 'magnifier', 'thumb', 'question', 'alert', 'think', 'sit', 'stand', 'tea', 'milk', 'ring', 'hang', 'sleep']

function todayKey(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 轻量读取本机状态（直接读 localStorage，避免把种子与规则引擎打进首屏包） */
function factsFor(role: TipRole): string {
  if (role === 'merchant') {
    const biz = readKV<unknown>('merchant:business', null)
    const products = readKV<{ public?: unknown }[]>('merchant:products', [])
    return [biz ? '已选业态' : '未选业态', `产品 ${products.length} 件`, `已公示 ${products.filter((p) => p.public).length} 件`].join('；')
  }
  const profile = readKV<{ members?: { heightCm?: number | null; weightKg?: number | null }[] }>('profile', { members: [] })
  const members = Array.isArray(profile.members) ? profile.members : []
  const hasHealth = members.some((m) => m.heightCm !== null && m.heightCm !== undefined && m.weightKg !== null && m.weightKg !== undefined)
  const history = readKV<unknown[]>('history', [])
  const diary = readKV<{ meals?: { items?: { kcal?: number }[] }[] }>(`diary:${todayKey()}`, { meals: [] })
  const meals = Array.isArray(diary?.meals) ? diary.meals : []
  const items = meals.flatMap((m) => (m && Array.isArray(m.items) ? m.items : []))
  const kcal = Math.round(items.reduce((sum, it) => sum + (typeof it?.kcal === 'number' && Number.isFinite(it.kcal) ? it.kcal : 0), 0))
  const diaryFact = items.length ? `今日已记 ${items.length} 条、约 ${kcal} kcal` : '今日无饮食记录'
  return [
    hasHealth ? '已填身高体重' : '未填身高体重',
    history.length ? `本机核验记录 ${history.length} 条` : '无核验记录',
    diaryFact,
  ].join('；')
}

/** 根据当前页面生成适合发送给服务端的路径（保留食物库 tab 查询） */
function tipPathOf(pathname: string, search: string): string {
  if (pathname === '/foods') {
    if (search.includes('tab=gi')) return '/foods?tab=gi'
    if (search.includes('tab=purine')) return '/foods?tab=purine'
  }
  return pathname
}

/**
 * 右下角常驻小据：
 * 进入页面自动弹出气泡并给出建议；本地建议即时显示，同时请求 /api/tip 由 DeepSeek 生成更贴合当前页面的建议。
 * 支持换一条、收起、点击小据重新打开；动作与跳转路径由服务端白名单校验。
 */
export function FloatingMascot({ role }: { role: TipRole }) {
  const { pathname, search } = useLocation()
  const tipPath = useMemo(() => tipPathOf(pathname, search), [pathname, search])
  const [tip, setTip] = useState<TipPayload | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const seqRef = useRef(0)

  useEffect(() => {
    const seq = ++seqRef.current
    const facts = factsFor(role)
    const local = localTip(role, tipPath, facts)
    setTip(local)
    setDismissed(false)
    setLoading(true)
    const openTimer = window.setTimeout(() => setOpen(true), 450)
    getTip({ role, path: tipPath, facts }).then((res) => {
      if (seq !== seqRef.current) return
      setTip(res)
      setLoading(false)
    })
    return () => {
      window.clearTimeout(openTimer)
      seqRef.current += 1
    }
  }, [role, tipPath])

  const refresh = async () => {
    const seq = ++seqRef.current
    setLoading(true)
    const facts = factsFor(role)
    const res = await getTip({ role, path: tipPath, facts, refresh: true })
    if (seq !== seqRef.current) return
    setTip(res)
    setLoading(false)
    setOpen(true)
    setDismissed(false)
  }

  if (!tip) return null
  const pose: MascotPose = POSES.includes(tip.pose as MascotPose) ? (tip.pose as MascotPose) : 'wave'

  return (
    <div className={`float-mascot float-mascot--${role}`}>
      {open ? (
        <div className={`float-mascot__bubble${loading ? ' is-loading' : ''}`} role="status" aria-live="polite">
          <div className="float-mascot__head">
            <span className="tag tag--moss">小据提示</span>
            <div className="float-mascot__tools">
              <button type="button" className="link-btn" onClick={() => void refresh()} disabled={loading}>
                {loading ? '换一条…' : '换一条'}
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setOpen(false)
                  setDismissed(true)
                }}
              >
                收起
              </button>
            </div>
          </div>
          <p className="float-mascot__text">{tip.text}</p>
          <Link className="btn btn--primary btn--sm float-mascot__cta" to={tip.to} onClick={() => setOpen(false)}>
            {tip.cta}
            <Icon name="arrow-right" size={16} />
          </Link>
          <span className="float-mascot__tail" aria-hidden="true" />
        </div>
      ) : null}
      <button
        type="button"
        className={`float-mascot__btn${open ? ' is-open' : ''}${loading ? ' is-loading' : ''}`}
        onClick={() => {
          if (open) setOpen(false)
          else {
            setOpen(true)
            setDismissed(false)
            if (!tip) void refresh()
          }
        }}
        aria-label={open ? '收起小据提示' : '打开小据提示'}
        aria-expanded={open}
      >
        <span className="float-mascot__art" aria-hidden="true">
          <Mascot pose={pose} size={68} />
        </span>
        {!open && !dismissed ? <span className="float-mascot__dot" aria-hidden="true" /> : null}
      </button>
    </div>
  )
}
