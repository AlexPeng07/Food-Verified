import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FeatureIcon, Icon } from '../components/Icons'
import { HeroMascot } from '../components/HeroMascot'
import { ArchiveCard } from '../components/domain'
import { ToolDirectory } from '../components/ToolDirectory'
import { Card, SourceBadge } from '../components/ui'
import { mascotReact } from '../lib/mascotBus'
import { archiveProducts, glossary, topics } from '../lib/seed'
import { DATA_COUNTS } from '../lib/dataStats'
import { countTools, ENTRY_TOOL_GROUPS } from '../lib/toolDirectory'
import '../styles/entry.css'

const HERO_STATS = [
  { value: DATA_COUNTS.products, label: '件商品档案' },
  { value: DATA_COUNTS.purine, label: '条嘌呤数据' },
  { value: DATA_COUNTS.gi, label: '条 GI 分级' },
  { value: DATA_COUNTS.claims, label: '条声称规则' },
]

/**
 * 入口页 `/` —— 艺术标题 + 识别档案卡 Hero + 双角色入口 + 分组功能台 + 内容条
 * 保持原有结构与路由：主视觉、两张主卡、功能台、今日内容、小据时刻。
 */
export default function EntryPage() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [mascotPoke, setMascotPoke] = useState(0)
  const [titlePoked, setTitlePoked] = useState(false)
  const titlePokeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (titlePokeTimerRef.current !== null) window.clearTimeout(titlePokeTimerRef.current)
    }
  }, [])

  const word = useMemo(() => {
    const day = Math.floor(Date.now() / 86400000)
    return glossary[day % glossary.length]
  }, [])

  const topic = useMemo(() => {
    const day = Math.floor(Date.now() / 86400000)
    return topics[day % topics.length]
  }, [])

  const recent = useMemo(() => archiveProducts.slice(0, 3), [])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const keyword = q.trim()
    mascotReact({
      pose: 'search',
      face: 'happy',
      message: keyword ? `出发，我去翻「${keyword.slice(0, 10)}」相关的商品、食物和标准！` : '出发，我去全站翻一翻！',
      tone: 'info',
    })
    navigate(keyword ? `/search?q=${encodeURIComponent(keyword)}` : '/search')
  }

  const pokeTitleMascot = () => {
    setMascotPoke((n) => n + 1)
    setTitlePoked(true)
    if (titlePokeTimerRef.current !== null) window.clearTimeout(titlePokeTimerRef.current)
    titlePokeTimerRef.current = window.setTimeout(() => setTitlePoked(false), 720)
  }

  return (
    <div className="stack stack--lg entry-page">
      {/* 品牌区：艺术标题 + 趴姿小据 + 搜索 + 真实数据 + 可交互识别档案卡 */}
      <section className="entry-hero" aria-label="食安有据是什么">
        <div className="entry-hero__main">
          <span className="entry-hero__eyebrow">
            <span className="entry-hero__pulse" aria-hidden="true" />
            小据 · 包装核验助手已上线
          </span>

          <div className="entry-hero__titlewrap">
            <h1 className="entry-hero__title">
              <span className="entry-hero__line">把包装上的一句话，</span>
              <span className="entry-hero__line">
                拆成<span className="entry-hero__mark">可以核对<span className="entry-hero__mark-bg" aria-hidden="true" /></span>的条件。
              </span>
            </h1>
            <button
              type="button"
              className={`entry-hero__title-mascot${titlePoked ? ' is-poked' : ''}`}
              onClick={pokeTitleMascot}
              aria-label="戳一戳趴在标题上的小据，让它换个动作"
              title="戳一戳小据"
            >
              <img src="/mascot/xiaoju-lying.png" alt="小据趴在标题上" width={640} height={349} draggable={false} />
              <span className="entry-hero__title-spark" aria-hidden="true">
                <FeatureIcon name="spark" size={18} />
              </span>
            </button>
            <span className="entry-hero__spark entry-hero__spark--b" aria-hidden="true">
              <FeatureIcon name="spark" size={15} />
            </span>
          </div>

          <form className="hero-search" role="search" onSubmit={submit}>
            <span className="hero-search__icon" aria-hidden="true">
              <Icon name="search" size={19} />
            </span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              placeholder="搜商品、食物、声称、标准、商家与功能"
              aria-label="全站搜索"
            />
            <Link
              className="hero-search__cam"
              to="/scan"
              aria-label="拍照核验"
              title="拍照核验"
              onClick={() => mascotReact({ pose: 'scan', face: 'happy', message: '走，先去拍一张包装，我陪你一项项核对。', tone: 'info' })}
            >
              <FeatureIcon name="camera" size={20} />
            </Link>
            <button type="submit" className="btn btn--primary btn--sm hero-search__btn">
              搜索
            </button>
          </form>

          <div className="hero-quick">
            <Link className="hero-quick__pill" to="/search">
              <Icon name="search" size={15} />
              全站搜索
            </Link>
            <Link className="hero-quick__pill" to="/shops">
              <FeatureIcon name="shop" size={16} />
              商家公示
            </Link>
            <Link className="hero-quick__pill" to="/ai">
              <FeatureIcon name="spark" size={16} />
              小据 AI
            </Link>
          </div>

          <div className="hero-stats" aria-label="平台数据">
            {HERO_STATS.map((s) => (
              <div className="hero-stat" key={s.label}>
                <b>{s.value}</b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
        </div>

        <HeroMascot query={q} searchFocused={searchFocused} pokeSignal={mascotPoke} />
      </section>

      {/* 两张主卡 */}
      <section className="entry-duo" aria-label="选择入口">
        <Link
          to="/home"
          className="entry-role entry-role--consumer"
          onClick={() => mascotReact({ pose: 'wave', face: 'happy', message: '走，去用户页慢慢逛，我全程陪着你。', tone: 'info' })}
        >
          <span className="tape tape--left" aria-hidden="true" />
          <span className="entry-role__top">
            <span className="entry-role__icon">
              <FeatureIcon name="camera" size={32} />
            </span>
            <span className="entry-role__kind">消费者端</span>
          </span>
          <span className="entry-role__title">我是消费者</span>
          <span className="entry-role__text">看商品档案与配料、拍包装自动识别，还有食物查询和身体工具。</span>
          <span className="entry-role__tags">
            <span>拍照识别</span>
            <span>商品档案</span>
            <span>食物查询</span>
            <span>身体工具</span>
          </span>
          <span className="entry-role__foot">
            <span className="btn btn--primary btn--sm entry-role__cta">进入用户页</span>
            <span className="entry-role__arrow" aria-hidden="true">
              <Icon name="arrow-right" size={18} />
            </span>
          </span>
        </Link>

        <Link
          to="/merchant"
          className="entry-role entry-role--merchant"
          onClick={() => mascotReact({ pose: 'card', face: 'happy', message: '去商家工作台，先把标签照一照再公示。', tone: 'info' })}
        >
          <span className="tape tape--right" aria-hidden="true" />
          <span className="entry-role__top">
            <span className="entry-role__icon">
              <FeatureIcon name="shop" size={32} />
            </span>
            <span className="entry-role__kind">商家端</span>
          </span>
          <span className="entry-role__title">我是商家</span>
          <span className="entry-role__text">印之前先照一照：标签声称自查、营养标签生成与公示二维码，一站整理。</span>
          <span className="entry-role__tags">
            <span>声称自查</span>
            <span>营养标签</span>
            <span>公示二维码</span>
            <span>消费者反馈</span>
          </span>
          <span className="entry-role__foot">
            <span className="btn btn--soft btn--sm entry-role__cta">进入商家端</span>
            <span className="entry-role__arrow" aria-hidden="true">
              <Icon name="arrow-right" size={18} />
            </span>
          </span>
        </Link>
      </section>

      {/* 功能台：分组目录，全部用户端能力 + 商家自查快捷入口 */}
      <section className="entry-bench" aria-label="功能台">
        <div className="entry-bench__head">
          <div>
            <span className="entry-bench__kicker">小据的工具箱</span>
            <h2 className="entry-bench__title">功能台</h2>
            <p className="entry-bench__sub">
              共 {countTools(ENTRY_TOOL_GROUPS)} 项能力：小据 AI、身体与饮食、食物与营养、实用小工具、核验与档案（含商家公示）、学习与社区、商家自查
            </p>
          </div>
          <Link className="btn btn--ghost btn--sm entry-bench__more" to="/home">
            打开用户页
            <Icon name="arrow-right" size={16} />
          </Link>
        </div>
        <ToolDirectory groups={ENTRY_TOOL_GROUPS} />
      </section>

      {/* 内容条：今日一条标签知识 + 最近档案 */}
      <section className="strip entry-strip" aria-label="今日内容">
        <Card className="wordcard" tape="center">
          <div className="row row--between">
            <span className="tag tag--moss">今天认识一个标签词</span>
            <span className="tiny">术语词典</span>
          </div>
          <div className="wordcard__term">{word.term}</div>
          <p className="muted">{word.plain}</p>
          <p className="tiny">{word.watch}</p>
          <Link className="section__more" to="/topics">
            看专题：{topic.title}
          </Link>
        </Card>

        <Card className="stack stack--sm">
          <div className="row row--between">
            <h2 className="card__title">最近档案</h2>
            <Link className="section__more" to="/products">
              全部
            </Link>
          </div>
          {recent.map((p) => (
            <ArchiveCard key={p.id} product={p} no={p.no} to={`/products/${p.id}`} claimCount={p.claims.length} />
          ))}
          <p className="tiny">
            档案库共 {DATA_COUNTS.products} 件：社区用户 我爱吃吃 已上传 {archiveProducts.length} 组商品档案 <SourceBadge kind="provided" />（按图转录），另有 {DATA_COUNTS.demoProducts} 组合成示例 <SourceBadge kind="demo" /> 用于对照查看。
          </p>
        </Card>
      </section>

      {/* 小据时刻：引导到两条主线 */}
      <Card className="entry-moment">
        <div className="entry-moment__mascot" aria-hidden="true">
          <img src="/mascot/xiaoju-wave.png" alt="" width={360} height={424} loading="lazy" decoding="async" />
        </div>
        <div className="entry-moment__body">
          <span className="entry-moment__kicker">小据时刻</span>
          <p className="bubble entry-moment__bubble">
            不知道从哪开始？先挑一件手边的包装，拍正面、配料表、营养成分表；只有正面也行，缺哪一项我会直说。
          </p>
          <div className="entry-moment__actions">
            <Link
              className="btn btn--primary btn--sm"
              to="/scan"
              onClick={() => mascotReact({ pose: 'scan', face: 'happy', message: '走，先去拍一张包装，我陪你一项项核对。', tone: 'info' })}
            >
              从拍照开始
              <Icon name="arrow-right" size={16} />
            </Link>
            <Link
              className="btn btn--ghost btn--sm"
              to="/ask"
              onClick={() => mascotReact({ pose: 'think', face: 'smile', message: '想问什么都可以，我带着来源回答你。', tone: 'info' })}
            >
              直接问小据
            </Link>
          </div>
        </div>
      </Card>
    </div>
  )
}
