import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FeatureIcon, Icon, type FeatureIconName } from '../components/Icons'
import { HeroMascot } from '../components/HeroMascot'
import { ArchiveCard } from '../components/domain'
import { ToolDirectory } from '../components/ToolDirectory'
import { Card, SourceBadge } from '../components/ui'
import { mascotReact } from '../lib/mascotBus'
import { archiveProducts, glossary, topics } from '../lib/seed'
import { DATA_COUNTS } from '../lib/dataStats'
import { ENTRY_TOOL_GROUPS, type ToolEntry, type ToolGroup } from '../lib/toolDirectory'
import {
  HOT_SEARCHES,
  listRecentTools,
  readResumeItems,
  rememberRecentTool,
  type RecentTool,
  type ResumeItem,
} from '../lib/homeExtras'
import '../styles/entry.css'

const HERO_STATS = [
  { value: DATA_COUNTS.products, label: '件商品档案' },
  { value: DATA_COUNTS.purine, label: '条嘌呤数据' },
  { value: DATA_COUNTS.gi, label: '条 GI 分级' },
  { value: DATA_COUNTS.claims, label: '条声称规则' },
]

const HOME_SCENES: { to: string; icon: FeatureIconName; title: string; hint: string }[] = [
  { to: '/scan', icon: 'camera', title: '想核对一件包装', hint: '拍正面、配料表、营养表' },
  { to: '/claims', icon: 'tag', title: '想弄懂一个说法', hint: '0 蔗糖、无糖、低钠逐条看条件' },
  { to: '/diary', icon: 'notepad', title: '想记下今天吃了什么', hint: '三餐记录与能量、营养汇总' },
  { to: '/merchant/check/claim', icon: 'checklist', title: '想给产品做自查', hint: '声称、标签、配料与致敏自查' },
]

const ASK_SUGGESTIONS = ['0 蔗糖能说成无糖吗？', '反式脂肪 0 就是完全没有吗？', '低钠的阈值是多少？']

/**
 * 入口页 `/` —— 艺术标题 + 识别档案卡 Hero + 双角色入口 + 场景推荐/分组功能台 + 内容条
 * 保持原有结构与路由：主视觉、接着上次、两张主卡、功能台、今日内容、小据时刻。
 */
export default function EntryPage() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [mascotPoke, setMascotPoke] = useState(0)
  const [titlePoked, setTitlePoked] = useState(false)
  const titlePokeTimerRef = useRef<number | null>(null)
  const [wordIdx, setWordIdx] = useState(() => {
    const day = Math.floor(Date.now() / 86400000)
    return day % glossary.length
  })
  const [recentTools, setRecentTools] = useState<RecentTool[]>(() => listRecentTools())
  const resumeItems = useMemo<ResumeItem[]>(() => readResumeItems(), [])

  useEffect(() => {
    return () => {
      if (titlePokeTimerRef.current !== null) window.clearTimeout(titlePokeTimerRef.current)
    }
  }, [])

  const word = glossary[wordIdx % glossary.length]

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

  const swapWord = () => {
    setWordIdx((i) => (i + 1) % glossary.length)
  }

  const handleToolOpen = (entry: ToolEntry, group: ToolGroup) => {
    setRecentTools(
      rememberRecentTool({
        to: entry.to,
        title: entry.title,
        icon: entry.icon,
        group: group.title,
      }),
    )
  }

  return (
    <div className="stack stack--lg entry-page">
      {/* 品牌区：艺术标题 + 趴姿小据 + 搜索 + 真实数据 + 可交互识别档案卡 */}
      <section className="entry-hero" aria-label="食安有据是什么">
        <div className="entry-hero__main">
          <span className="entry-hero__eyebrow">
            <span className="entry-hero__pulse" aria-hidden="true" />
            小据 ·智能健康助手已上线
          </span>

          <div className="entry-hero__titlewrap">
            <h1 className="entry-hero__title">
              <span className="entry-hero__line entry-hero__line--brand">食安有据</span>
              <span className="entry-hero__line entry-hero__line--sub">让消费者查得清、商家说得明，</span>
              <span className="entry-hero__line entry-hero__line--sub">
                让每一口饮食都<span className="entry-hero__mark">有据可依<span className="entry-hero__mark-bg" aria-hidden="true" /></span>。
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
              aria-label="拍商品或拍商家码"
              title="拍商品或拍商家码"
              onClick={() => mascotReact({ pose: 'scan', face: 'happy', message: '走，先去拍一张包装，我陪你一项项核对。', tone: 'info' })}
            >
              <FeatureIcon name="camera" size={20} />
            </Link>
            <button type="submit" className="btn btn--primary btn--sm hero-search__btn">
              搜索
            </button>
          </form>

          <div className="hero-hot" aria-label="热门搜索">
            <span className="hero-hot__label">试试搜</span>
            {HOT_SEARCHES.map((term) => (
              <Link key={term} className="hero-hot__item" to={`/search?q=${encodeURIComponent(term)}`}>
                {term}
              </Link>
            ))}
          </div>

          <div className="hero-quick">
            <Link className="hero-quick__pill" to="/scan">
              <FeatureIcon name="camera" size={16} />
              拍商品
            </Link>
            <Link className="hero-quick__pill" to="/scan/barcode?mode=qr">
              <FeatureIcon name="qr" size={16} />
              拍商家码
            </Link>
            <Link className="hero-quick__pill" to="/search">
              <Icon name="search" size={15} />
              全站搜索
            </Link>
            <Link className="hero-quick__pill" to="/shops">
              <FeatureIcon name="shop" size={16} />
              商家公示
            </Link>
            <Link className="hero-quick__pill" to="/products">
              <FeatureIcon name="box" size={16} />
              商品档案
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

      {/* 接着上次：来自这台设备的本机记录 */}
      {resumeItems.length > 0 ? (
        <section className="entry-resume" aria-label="接着上次">
          <div className="entry-resume__head">
            <span className="entry-resume__kicker">接着上次</span>
            <span className="entry-resume__hint">本机记录 · 随时可继续</span>
          </div>
          <div className="entry-resume__grid">
            {resumeItems.map((item) => (
              <Link
                key={item.kicker}
                className="entry-resume__card"
                to={item.to}
                onClick={() =>
                  mascotReact({ pose: 'point', face: 'happy', message: `继续看「${item.kicker}」，我陪你接着来。`, tone: 'info' })
                }
              >
                <span className="entry-resume__icon" aria-hidden="true">
                  <FeatureIcon name={item.icon} size={20} />
                </span>
                <span className="entry-resume__text">
                  <em>{item.kicker}</em>
                  <strong>{item.title}</strong>
                  <span>{item.meta}</span>
                </span>
                <Icon name="chevron-right" size={15} />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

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
            <span className="entry-role__heading">
              <span className="entry-role__title">我是消费者</span>
              <span className="entry-role__kind">消费者端</span>
            </span>
            <span className="entry-role__art" aria-hidden="true">
              <img src="/mascot/xiaoju-read.png" alt="" width={190} height={259} loading="lazy" decoding="async" />
            </span>
          </span>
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
            <span className="entry-role__heading">
              <span className="entry-role__title">我是商家</span>
              <span className="entry-role__kind">商家端</span>
            </span>
            <span className="entry-role__art" aria-hidden="true">
              <img src="/mascot/xiaoju-stamp.png" alt="" width={190} height={232} loading="lazy" decoding="async" />
            </span>
          </span>
          <span className="entry-role__text">印之前先照一照：标签声称自查、营养标签生成与公示二维码，一站整理。</span>
          <span className="entry-role__tags">
            <span>声称自查</span>
            <span>营养标签</span>
            <span>公示二维码</span>
            <span>消费者反馈</span>
          </span>
          <span className="entry-role__foot">
            <span className="btn btn--primary btn--sm entry-role__cta">进入商家端</span>
            <span className="entry-role__arrow" aria-hidden="true">
              <Icon name="arrow-right" size={18} />
            </span>
          </span>
        </Link>
      </section>

      {/* 功能台：场景推荐 + 最近用过 + 分组目录 */}
      <section className="entry-bench" aria-label="功能台">
        <div className="entry-bench__head">
          <div>
            <span className="entry-bench__kicker">小据的工具箱</span>
            <h2 className="entry-bench__title">功能台</h2>
          </div>
          <Link className="btn btn--ghost btn--sm entry-bench__more" to="/home">
            打开用户页
            <Icon name="arrow-right" size={16} />
          </Link>
        </div>

        <div className="entry-bench__scenes" aria-label="按场景找工具">
          {HOME_SCENES.map((s) => (
            <Link key={s.to} className="entry-bench__scene" to={s.to}>
              <span className="entry-bench__sceneic" aria-hidden="true">
                <FeatureIcon name={s.icon} size={20} />
              </span>
              <strong>{s.title}</strong>
              <span>{s.hint}</span>
              <Icon className="entry-bench__scenearrow" name="arrow-right" size={15} />
            </Link>
          ))}
        </div>

        {recentTools.length > 0 ? (
          <div className="entry-bench__recent" aria-label="最近使用的工具">
            <span className="entry-bench__recentlabel">最近用过</span>
            {recentTools.map((t) => (
              <Link key={t.to} className="entry-bench__recentitem" to={t.to} title={`${t.group} · ${t.title}`}>
                <FeatureIcon name={t.icon} size={16} />
                {t.title}
              </Link>
            ))}
          </div>
        ) : null}

        <ToolDirectory groups={ENTRY_TOOL_GROUPS} onToolClick={handleToolOpen} />
      </section>

      {/* 内容条：今日一条标签知识 + 最近档案 */}
      <section className="strip entry-strip" aria-label="今日内容">
        <Card className="wordcard entry-wordcard" tape="center">
          <div className="row row--between">
            <span className="tag tag--moss">今天认识一个标签词</span>
            <button type="button" className="entry-wordcard__swap" onClick={swapWord} aria-label="换一个标签词" title="换一个标签词">
              <Icon name="refresh" size={13} />
              换个词
            </button>
          </div>
          <Link className="wordcard__term" to={`/translate?text=${encodeURIComponent(word.term)}`} title="去标签翻译查看这个词">
            {word.term}
          </Link>
          <p className="muted">{word.plain}</p>
          <p className="tiny">{word.watch}</p>
          <div className="entry-wordcard__foot">
            <Link className="section__more" to={`/ask?q=${encodeURIComponent(`${word.term}是什么意思`)}`}>
              问小据这个词
            </Link>
            <Link className="section__more" to={`/topics/${topic.id}`}>
              看专题：{topic.title}
            </Link>
          </div>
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
          <div className="entry-moment__asks">
            <span>试着问小据：</span>
            {ASK_SUGGESTIONS.map((question) => (
              <Link key={question} className="entry-moment__ask" to={`/ask?q=${encodeURIComponent(question)}`}>
                {question}
              </Link>
            ))}
          </div>
        </div>
      </Card>
    </div>
  )
}
