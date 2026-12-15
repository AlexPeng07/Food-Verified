import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FeatureIcon, Icon } from '../components/Icons'
import { Mascot } from '../components/Mascot'
import { ArchiveCard } from '../components/domain'
import { ToolDirectory } from '../components/ToolDirectory'
import { Card, Disclaimer, SourceBadge } from '../components/ui'
import { ASSETS } from '../lib/assets'
import { archiveProducts, glossary, topics } from '../lib/seed'
import { countTools, ENTRY_TOOL_GROUPS } from '../lib/toolDirectory'

/**
 * 入口页 `/` —— 两张主卡 + 分组功能台 + 内容条（15 §3.1）
 * 首屏同时出现：主视觉、两张主卡、功能台、一条内容、免责声明。
 */
export default function EntryPage() {
  const navigate = useNavigate()
  const [q, setQ] = useState('')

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
    navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search')
  }

  return (
    <div className="stack stack--lg">
      {/* 品牌区：主张 + 一句话 + 全局搜索 + 3D 小据 */}
      <section className="hero" aria-label="食安有据是什么">
        <h1 className="hero__title">
          把包装上的一句话，
          <br />
          拆成可以核对的条件。
        </h1>
        <p className="hero__lead">依据公开标准文本，把标签标示值拆成可核对的条件，给出四态结论与条款依据。</p>
        <div className="hero__mascot">
          <span className="tape" aria-hidden="true" />
          <img src={ASSETS.clay} alt="小据插画" width={280} height={280} />
        </div>
        <form className="search hero__search" role="search" onSubmit={submit}>
          <Icon name="search" size={20} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜商品、食物、声称、标准、商家与功能"
            aria-label="全站搜索"
          />
          <button type="submit" className="btn btn--sm btn--soft">
            搜索
          </button>
        </form>
        <div className="row hero__quick" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Link className="btn btn--ghost btn--sm" to="/search">
            全站搜索
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/shops">
            商家公示
          </Link>
          <Link className="btn btn--ghost btn--sm" to="/ai">
            小据 AI
          </Link>
        </div>
        <div className="hero__meta">
          <span className="tag tag--moss">四态结论</span>
          <span className="tag tag--plain">条款可查</span>
          <span className="tag tag--plain">个人空间</span>
        </div>
      </section>

      {/* 两张主卡 */}
      <section className="duo" aria-label="选择入口">
        <Link to="/home" className="maincard">
          <span className="tape tape--left" aria-hidden="true" />
          <span className="maincard__icon">
            <FeatureIcon name="camera" size={40} />
          </span>
          <span className="maincard__title">我是消费者</span>
          <span className="maincard__text">看商品档案与配料、拍包装自动识别，还有食物查询和身体工具。</span>
          <span className="btn btn--primary maincard__cta">进入用户页</span>
        </Link>

        <Link to="/merchant" className="maincard maincard--merchant">
          <span className="tape tape--right" aria-hidden="true" />
          <span className="maincard__icon">
            <FeatureIcon name="shop" size={40} />
          </span>
          <span className="maincard__title">我是商家</span>
          <span className="maincard__text">印之前先照一照，别等被投诉。</span>
          <span className="btn btn--soft maincard__cta">进入商家端</span>
        </Link>
      </section>

      {/* 功能台：分组目录，全部用户端能力 + 商家自查快捷入口 */}
      <section aria-label="功能台">
        <div className="section__head" style={{ marginBottom: 'var(--sp-3)' }}>
          <div>
            <h2 className="section__title">功能台</h2>
            <p className="section__sub">
              共 {countTools(ENTRY_TOOL_GROUPS)} 项能力：小据 AI、身体与饮食、食物与营养、实用小工具、核验与档案（含商家公示）、学习与社区、商家自查
            </p>
          </div>
          <Link className="section__more" to="/home">
            打开用户页
          </Link>
        </div>
        <ToolDirectory groups={ENTRY_TOOL_GROUPS} />
      </section>

      {/* 内容条：今日一条标签知识 + 最近档案 */}
      <section className="strip" aria-label="今日内容">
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
            社区用户 我爱吃吃 已上传 {archiveProducts.length} 组商品档案 <SourceBadge kind="provided" />（按图转录）；合成示例 <SourceBadge kind="demo" /> 用于对照查看。
          </p>
        </Card>
      </section>

      {/* 小据时刻：引导到两条主线 */}
      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 92 }}>
            <Mascot pose="wave" size={92} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            不知道从哪开始？先挑一件手边的包装，拍正面、配料表、营养成分表；只有正面也行，缺哪一项我会直说。
          </div>
        </div>
        <Disclaimer kind="user" />
      </Card>
    </div>
  )
}
