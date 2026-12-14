import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Mascot } from '../components/Mascot'
import { EmptyState } from '../components/States'
import { OUTCOME_CLASS, OUTCOME_LABEL, StateBadge } from '../components/Icons'
import { BigCard, Card, Disclaimer, FunctionCard, Section, SourceBadge } from '../components/ui'
import { COPY } from '../lib/copy'
import { listHistory } from '../lib/models'
import { topics } from '../lib/seed'

/**
 * 用户端首页 `/home` —— 四张大卡 + 小功能台 + 最近核验（15 §3.2）
 */
export default function UserHomePage() {
  const history = useMemo(() => listHistory().slice(0, 4), [])
  const picked = useMemo(() => topics.slice(0, 3), [])

  return (
    <div className="stack stack--lg">
      <section className="selfhead">
        <span className="tag tag--moss selfhead__tag">消费者端</span>
        <h1 className="selfhead__title">今天想核对什么？</h1>
        <div className="selfhead__mascot" aria-hidden="true">
          <Mascot pose="wave" size={88} />
        </div>
        <p className="lead selfhead__lead">拍照、手动录入、扫商家码、从档案库选，四条路都能到同一个结果页。</p>
      </section>

      <section className="bigcards" aria-label="四张主卡">
        <BigCard to="/scan" icon="camera" title="拍照核验" text="正面、配料表、营养成分表，缺哪张都行。" action="开始" tone="moss" />
        <BigCard to="/translate" icon="translate" title="文字 / 配料翻译" text="把一句宣传语或配料表，拆成能核对的说法。" action="去翻译" />
        <BigCard to="/scan/barcode" icon="qr" title="扫商家公示码" text="扫一下店里的公示码，看商家自述与同源结论。" action="去扫码" />
        <BigCard to="/topics" icon="booklet" title="科普专题" text="12 个专题，每个都挂标准条款。" action="看专题" />
      </section>

      <section aria-label="小功能台">
        <div className="section__head" style={{ marginBottom: 'var(--sp-3)' }}>
          <div>
            <h2 className="section__title">小功能台</h2>
            <p className="section__sub">查食物、算份量、拆话术、看储存</p>
          </div>
          <Link className="section__more" to="/tools">
            全部工具
          </Link>
        </div>
        <div className="desk">
          <FunctionCard to="/foods" icon="apple" title="食物库" />
          <FunctionCard to="/foods?tab=gi" icon="curve" title="GI" />
          <FunctionCard to="/foods?tab=purine" icon="molecule" title="嘌呤" />
          <FunctionCard to="/tools" icon="calculator" title="工具台" />
          <FunctionCard to="/me" icon="user" title="我的档案" />
          <FunctionCard to="/diary" icon="notepad" title="饮食日记" />
          <FunctionCard to="/goals" icon="ring" title="目标挑战" />
          <FunctionCard to="/cook" icon="pot" title="来做菜" />
          <FunctionCard to="/quiz" icon="qbook" title="知识闯关" />
          <FunctionCard to="/myths" icon="quote" title="话术拆解" />
          <FunctionCard to="/shelf-life" icon="calendar" title="保质期储存" />
        </div>
      </section>

      <Section title="最近核验" sub="只保存在这台设备" more="全部历史" moreTo="/history">
        {history.length ? (
          <div className="list">
            {history.map((h) => (
              <Link key={h.id} to={`/result/${h.id}`} className="list__item">
                <StateBadge outcome={h.status} size={30} />
                <span className="list__main">
                  <span className="list__title">
                    {h.name}{' '}
                    <SourceBadge kind={h.source === 'demo' ? 'demo' : h.source === 'merchant' ? 'merchant' : 'photo'} />
                  </span>
                  <span className="list__sub">
                    {OUTCOME_LABEL[h.status]} · {h.claimCount} 条声称 · {new Date(h.at).toLocaleDateString('zh-CN')}
                  </span>
                </span>
                <span className={`tag tag--${h.status === 'meets' ? 'moss' : h.status === 'not_meets' ? 'ochre' : 'stone'} ${OUTCOME_CLASS[h.status]}`}>
                  查看
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="card"
              title="这台设备上还没有核验记录"
              text="拍一件包装，或者先用示例商品走一遍完整流程。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to="/scan">
                    拍照核验
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/scan?demo=1">
                    用示例体验
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="推荐专题" sub="每个专题都挂标准条款" more="全部专题" moreTo="/topics">
        <div className="grid grid--3">
          {picked.map((t) => (
            <Link key={t.id} to={`/topics/${t.id}`} className="card card--interactive stack stack--sm" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="tag tag--plain">专题</span>
              <strong className="card__title">{t.title}</strong>
              <p className="card__sub">{t.summary}</p>
              <span className="section__more">读专题</span>
            </Link>
          ))}
        </div>
      </Section>

      <Card className="card--sunken">
        <div className="mascot-slot">
          <div style={{ flex: 'none', width: 88 }}>
            <Mascot pose="magnifier" size={88} />
          </div>
          <div className="bubble" style={{ marginBottom: 10 }}>
            我只做一件事：把包装上的话拆成可以核对的条件，再把条款摆给你看。
          </div>
        </div>
        <Disclaimer kind="user" />
        <p className="tiny" style={{ marginTop: 8 }}>
          {COPY.localOnly}
        </p>
      </Card>
    </div>
  )
}
