import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FeatureIcon, Icon } from '../components/Icons'
import { Mascot } from '../components/Mascot'
import { ArchiveCard } from '../components/domain'
import { Card, Disclaimer, FunctionCard, SourceBadge } from '../components/ui'
import { ASSETS } from '../lib/assets'
import { COPY } from '../lib/copy'
import { archiveProducts, glossary, topics } from '../lib/seed'

/**
 * 入口页 `/` —— 两张主卡 + 10 个功能台 + 内容条（15 §3.1）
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
    navigate(q.trim() ? `/products?q=${encodeURIComponent(q.trim())}` : '/products')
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
        <p className="hero__lead">只比对标签标示值与公开标准文本，给出四态结论与条款依据。</p>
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
            placeholder="搜商品、食物或声称"
            aria-label="全局搜索"
          />
          <button type="submit" className="btn btn--sm btn--soft">
            搜索
          </button>
        </form>
        <div className="hero__meta">
          <span className="tag tag--moss">四态结论</span>
          <span className="tag tag--plain">条款可查</span>
          <span className="tag tag--plain">数据在本机</span>
        </div>
        <p className="tiny hero__disc">{COPY.userDisclaimer}</p>
      </section>

      {/* 两张主卡 */}
      <section className="duo" aria-label="选择入口">
        <Link to="/scan" className="maincard">
          <span className="tape tape--left" aria-hidden="true" />
          <span className="maincard__icon">
            <FeatureIcon name="camera" size={40} />
          </span>
          <span className="maincard__title">我是消费者</span>
          <span className="maincard__text">拍一下，或者打一句话，看看它站不站得住。</span>
          <span className="btn btn--primary maincard__cta">开始核验</span>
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

      {/* 功能台 10 个 */}
      <section aria-label="功能台">
        <div className="section__head" style={{ marginBottom: 'var(--sp-3)' }}>
          <div>
            <h2 className="section__title">功能台</h2>
            <p className="section__sub">查食物、算份量、拆话术、看储存</p>
          </div>
          <Link className="section__more" to="/tools">
            全部工具
          </Link>
        </div>
        <div className="desk">
          <FunctionCard to="/foods" icon="apple" title="食物库" />
          <FunctionCard to="/foods?tab=gi" icon="curve" title="GI / 嘌呤" />
          <FunctionCard to="/tools" icon="calculator" title="工具台" />
          <FunctionCard to="/profile" icon="human" title="身体档案" />
          <FunctionCard to="/diary" icon="notepad" title="饮食日记" />
          <FunctionCard to="/goals" icon="ring" title="目标挑战" />
          <FunctionCard to="/cook" icon="pot" title="来做菜" />
          <FunctionCard to="/quiz" icon="qbook" title="知识闯关" />
          <FunctionCard to="/myths" icon="quote" title="话术拆解" />
          <FunctionCard to="/shelf-life" icon="calendar" title="保质期储存" />
        </div>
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
            最新入库为用户提供的商品档案 <SourceBadge kind="provided" />（按图转录、未做检测、待复核）；合成示例 <SourceBadge kind="demo" /> 仍用于演示。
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
