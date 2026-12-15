import { useEffect, useRef, useState } from 'react'
import { FeatureIcon } from './Icons'
import { Mascot, type MascotFace, type MascotPose } from './Mascot'
import '../styles/hero-mascot.css'

interface HeroMode {
  id: string
  label: string
  pose: MascotPose
  face: MascotFace
  line: string
}

const MODES: HeroMode[] = [
  {
    id: 'verify',
    label: '读配料',
    pose: 'magnifier',
    face: 'smile',
    line: '把配料表和营养表摊开，我陪你一条条对照。',
  },
  {
    id: 'scan',
    label: '扫包装',
    pose: 'scan',
    face: 'smile',
    line: '拍正面、配料表和营养表，我来识别整理成档案。',
  },
  {
    id: 'standard',
    label: '查标准',
    pose: 'idea',
    face: 'happy',
    line: '一个说法对应哪条标准、哪个条件，我翻给你看。',
  },
  {
    id: 'note',
    label: '写笔记',
    pose: 'write',
    face: 'smile',
    line: '有真实感受就写一句，帮下一位挑选的人少踩雷。',
  },
]

/**
 * 首页主视觉小据：可点击换动作 / 自动轮播 / 响应搜索输入，
 * 用多姿态角色 + 环绕标签卡 + 对话气泡强化吉祥物存在感。
 */
export function HeroMascot({ query, searchFocused }: { query: string; searchFocused: boolean }) {
  const [modeIdx, setModeIdx] = useState(0)
  const [poked, setPoked] = useState(false)
  const pokeTimerRef = useRef<number | null>(null)
  const q = query.trim()
  const typing = q.length > 0

  useEffect(() => {
    return () => {
      if (pokeTimerRef.current !== null) window.clearTimeout(pokeTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (typing || searchFocused) return
    const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    const timer = window.setInterval(() => setModeIdx((i) => (i + 1) % MODES.length), 4600)
    return () => window.clearInterval(timer)
  }, [typing, searchFocused, modeIdx])

  const active: HeroMode = typing
    ? {
        id: 'typing',
        label: '搜索中',
        pose: 'search',
        face: 'smile',
        line: `正在帮你翻「${q.slice(0, 12)}${q.length > 12 ? '…' : ''}」，商品、食物和标准一起找。`,
      }
    : searchFocused
      ? {
          id: 'search',
          label: '找线索',
          pose: 'magnifier',
          face: 'smile',
          line: '想查什么？商品、食物、声称、标准，都可以交给我。',
        }
      : MODES[modeIdx]

  const bounce = () => {
    setPoked(true)
    if (pokeTimerRef.current !== null) window.clearTimeout(pokeTimerRef.current)
    pokeTimerRef.current = window.setTimeout(() => setPoked(false), 680)
  }

  const nextMode = () => {
    bounce()
    if (!typing && !searchFocused) setModeIdx((i) => (i + 1) % MODES.length)
  }

  return (
    <div className={`hero-mascot${typing ? ' hero-mascot--typing' : ''}${searchFocused ? ' hero-mascot--searching' : ''}`}>
      <div className="hero-mascot__bubble" key={`${active.id}-${active.line}`}>
        <span className="hero-mascot__eyebrow">
          <span className="hero-mascot__dot" aria-hidden="true" />
          小据 · {active.label}
        </span>
        <p>{active.line}</p>
      </div>

      <div className="hero-mascot__scene">
        <button
          type="button"
          className={`hero-mascot__stage${poked ? ' is-poked' : ''}`}
          onClick={nextMode}
          aria-label={`小据当前动作：${active.label}，点击切换动作`}
          title="点我换个动作"
        >
          <span className="hero-mascot__ring" aria-hidden="true" />
          <span className="hero-mascot__art">
            <Mascot pose={active.pose} face={active.face} size={170} className="hero-mascot__svg" />
          </span>
          <span className="hero-mascot__shadow" aria-hidden="true" />
        </button>

        <span className="hero-mascot__chip hero-mascot__chip--a" aria-hidden="true">
          <FeatureIcon name="tag" size={14} />
          配料表
        </span>
        <span className="hero-mascot__chip hero-mascot__chip--b" aria-hidden="true">
          <FeatureIcon name="apple" size={14} />
          NRV%
        </span>
        <span className="hero-mascot__chip hero-mascot__chip--c" aria-hidden="true">
          <FeatureIcon name="checklist" size={14} />
          逐条核
        </span>
        <span className="hero-mascot__chip hero-mascot__chip--d" aria-hidden="true">
          <FeatureIcon name="booklet" size={14} />
          标准条款
        </span>
      </div>

      <div className="hero-mascot__modes" role="group" aria-label="切换小据动作">
        {MODES.map((m, i) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={!typing && !searchFocused && modeIdx === i}
            onClick={() => {
              setModeIdx(i)
              bounce()
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  )
}
