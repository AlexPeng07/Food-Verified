import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FeatureIcon, Icon } from './Icons'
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

const SCAN_ROWS: {
  id: string
  title: string
  desc: string
  icon: 'camera' | 'tag' | 'chart'
  tone: 'g' | 'o' | 's'
  to: string
}[] = [
  { id: 'front', title: '包装正面', desc: '商品名、品牌与净含量', icon: 'camera', tone: 'g', to: '/scan' },
  { id: 'ingredients', title: '配料表', desc: '配料顺序与致敏提示', icon: 'tag', tone: 'o', to: '/ingredients' },
  { id: 'nutrition', title: '营养成分表', desc: 'NRV% 与糖、钠、能量', icon: 'chart', tone: 's', to: '/tools?tool=nrv' },
]

const SCAN_TAGS = ['配料翻译', 'NRV%', '过敏原', '含量声称']

/**
 * 首页主视觉小据：可点击换动作 / 自动轮播 / 响应搜索输入，
 * 放在「包装识别档案」卡里，与识别项、标签和能力入口一起呈现。
 */
export function HeroMascot({
  query,
  searchFocused,
  pokeSignal = 0,
}: {
  query: string
  searchFocused: boolean
  pokeSignal?: number
}) {
  const [modeIdx, setModeIdx] = useState(0)
  const [poked, setPoked] = useState(false)
  const pokeTimerRef = useRef<number | null>(null)
  const lastPokeRef = useRef(pokeSignal)
  const q = query.trim()
  const typing = q.length > 0

  const bounce = () => {
    setPoked(true)
    if (pokeTimerRef.current !== null) window.clearTimeout(pokeTimerRef.current)
    pokeTimerRef.current = window.setTimeout(() => setPoked(false), 680)
  }

  useEffect(() => {
    return () => {
      if (pokeTimerRef.current !== null) window.clearTimeout(pokeTimerRef.current)
    }
  }, [])

  // 点击标题上趴着的小据，也会让这里的小据换个动作，形成两个小据的联动
  useEffect(() => {
    if (pokeSignal === lastPokeRef.current) return
    lastPokeRef.current = pokeSignal
    bounce()
    if (!typing && !searchFocused) setModeIdx((i) => (i + 1) % MODES.length)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pokeSignal])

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

  const nextMode = () => {
    bounce()
    if (!typing && !searchFocused) setModeIdx((i) => (i + 1) % MODES.length)
  }

  const focusRow =
    active.id === 'scan'
      ? 'all'
      : active.id === 'verify'
        ? 'ingredients'
        : active.id === 'standard'
          ? 'nutrition'
          : active.id === 'note'
            ? 'front'
            : ''

  return (
    <div className={`hero-mascot${typing ? ' hero-mascot--typing' : ''}${searchFocused ? ' hero-mascot--searching' : ''}`}>
      <div className="hero-mascot__bubble" key={`${active.id}-${active.line}`}>
        <span className="hero-mascot__eyebrow">
          <span className="hero-mascot__dot" aria-hidden="true" />
          小据 · {active.label}
        </span>
        <p>{active.line}</p>
      </div>

      <div className="hero-mascot__card">
        <div className="hero-mascot__cardhead">
          <span className="hero-mascot__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="hero-mascot__cardtitle">包装识别档案</span>
          <span className="hero-mascot__badge">
            <Icon name="check" size={11} />
            支持 3 项识别
          </span>
        </div>

        <div className="hero-mascot__cardbody">
          <div className="hero-mascot__scene">
            <button
              type="button"
              className={`hero-mascot__stage${poked ? ' is-poked' : ''}`}
              onClick={nextMode}
              aria-label={`小据当前动作：${active.label}，点击切换动作`}
              title="点我换个动作"
            >
              <span className="hero-mascot__blob" aria-hidden="true" />
              <span className="hero-mascot__ring" aria-hidden="true" />
              <span className="hero-mascot__art">
                <Mascot pose={active.pose} face={active.face} size={170} className="hero-mascot__svg" />
              </span>
              <span className="hero-mascot__shadow" aria-hidden="true" />
            </button>

            <span className="hero-mascot__chip hero-mascot__chip--a" aria-hidden="true">
              <FeatureIcon name="tag" size={12} />
              配料表
            </span>
            <span className="hero-mascot__chip hero-mascot__chip--b" aria-hidden="true">
              <FeatureIcon name="apple" size={12} />
              NRV%
            </span>
            <span className="hero-mascot__chip hero-mascot__chip--c" aria-hidden="true">
              <FeatureIcon name="checklist" size={12} />
              逐条核
            </span>
            <span className="hero-mascot__chip hero-mascot__chip--d" aria-hidden="true">
              <FeatureIcon name="booklet" size={12} />
              标准条款
            </span>
          </div>

          <div className="hero-mascot__scan">
            <div className="hero-mascot__flow" aria-label="识别流程">
              <span>拍三张</span>
              <Icon name="arrow-right" size={11} />
              <span>自动填入</span>
              <Icon name="arrow-right" size={11} />
              <span>逐条对照</span>
            </div>
            <div className="hero-mascot__rows">
              {SCAN_ROWS.map((row) => {
                const focused = focusRow === 'all' || focusRow === row.id
                return (
                  <Link key={row.id} to={row.to} className={`hero-mascot__row${focused ? ' is-focus' : ''}`}>
                    <span className={`hero-mascot__rowic hero-mascot__rowic--${row.tone}`} aria-hidden="true">
                      <FeatureIcon name={row.icon} size={19} />
                    </span>
                    <span className="hero-mascot__rowtext">
                      <strong>{row.title}</strong>
                      <em>{row.desc}</em>
                    </span>
                    <span className="hero-mascot__rowok" aria-hidden="true">
                      <Icon name="check" size={11} />
                    </span>
                  </Link>
                )
              })}
            </div>
            <div className="hero-mascot__tags">
              {SCAN_TAGS.map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
          </div>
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

        <div className="hero-mascot__foot">
          <Link className="btn btn--primary btn--sm" to="/scan">
            <FeatureIcon name="camera" size={15} />
            拍商品
          </Link>
          <Link className="btn btn--primary btn--sm" to="/scan/barcode?mode=qr">
            <FeatureIcon name="qr" size={15} />
            拍商家码
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/products">
            看商品档案
          </Link>
        </div>
      </div>
    </div>
  )
}
