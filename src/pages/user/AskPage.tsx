import '../../styles/u3.css'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, SearchBar, Section, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { PRESET_QUESTIONS, answerQuestion, sourceTag, type AskAnswer, type SourceKind } from '../../lib/ask'

/**
 * 本机检索答疑 `/ask`（09 §2.14）
 * 没有大模型：把问题里的词和本机知识库做确定性匹配，命中才回答，并逐条给出可点开的来源。
 * 提问内容只在本机检索，不保存、不上传；无结果时输出固定话术；不显示“正在思考”打字效果。
 */

const KIND_LABEL: Record<SourceKind, string> = {
  claim: '声称',
  standard: '标准条款',
  faq: '常见问答',
  glossary: '术语',
  ingredient: '配料',
  myth: '话术',
}

export default function AskPage() {
  const [params] = useSearchParams()
  const qParam = params.get('q') ?? ''
  const [draft, setDraft] = useState(qParam)
  const [query, setQuery] = useState('')
  const [answer, setAnswer] = useState<AskAnswer | null>(null)
  const [failed, setFailed] = useState('')
  const [showAll, setShowAll] = useState(false)

  const run = (raw: string) => {
    const text = raw.trim()
    setQuery(text)
    if (!text) {
      setAnswer(null)
      setFailed('')
      return
    }
    try {
      setAnswer(answerQuestion(text))
      setFailed('')
    } catch (e) {
      setAnswer(null)
      setFailed(e instanceof Error ? e.message : String(e))
    }
  }

  /* 支持从结果页带 ?q= 直接检索 */
  useEffect(() => {
    if (!qParam) return
    setDraft(qParam)
    run(qParam)
    // 只在 URL 里的问题变化时检索一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qParam])

  const presets = showAll ? PRESET_QUESTIONS : PRESET_QUESTIONS.slice(0, 3)
  const followUps = PRESET_QUESTIONS.filter((p) => p.q !== query)

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="本机检索" title="问问档案室" lead="这里没有大模型：我把问题里的词和本机知识库逐条比对，命中才回答，并且每条都能点开来源。" />

      <Notice tone="sand">提问内容只在这台设备上检索，不保存、不上传。</Notice>

      <Card className="card--sunken">
        <MascotNote pose="magnifier" text="问得具体一点更容易命中，比如带上“蔗糖”“低钠”“每份”这样的词。" />
      </Card>

      <Section title="提问" sub="回车或点“查一下”开始检索">
        <div className="stack">
          <SearchBar value={draft} onChange={setDraft} placeholder="如：0 蔗糖能说成无糖吗" ariaLabel="输入要检索的问题" onSubmit={() => run(draft)} />
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => run(draft)}>
              查一下
              <Icon name="arrow-right" size={16} />
            </button>
            {query ? (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  setDraft('')
                  setQuery('')
                  setAnswer(null)
                  setFailed('')
                }}
              >
                清空
              </button>
            ) : null}
          </div>
          <div className="stack stack--sm">
            <span className="tiny">示例问题</span>
            <div className="chiprow">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="filter"
                  aria-pressed={query === p.q}
                  onClick={() => {
                    setDraft(p.q)
                    run(p.q)
                  }}
                >
                  {p.q}
                </button>
              ))}
            </div>
            <button type="button" className="link-btn" onClick={() => setShowAll((v) => !v)}>
              {showAll ? '只留三个' : `再看 ${PRESET_QUESTIONS.length - 3} 个`}
            </button>
          </div>
        </div>
      </Section>

      {failed ? (
        <Section title="检索出错">
          <Card>
            <ErrorState
              title="这次检索没跑成"
              text="本机知识库读取失败。可以重试，或改用拍照核验、查档案两条路。"
              onRetry={() => run(query)}
              retryLabel="重新检索"
              detail={failed}
              actions={
                <>
                  <Link className="btn btn--ghost btn--sm" to="/scan">
                    拍照核验
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/products">
                    查档案
                  </Link>
                </>
              }
            />
          </Card>
        </Section>
      ) : null}

      {query && !failed ? (
        <Section title="回答" sub={`检索词：${query}`}>
          {answer && answer.found ? (
            <div className="stack">
              <Card className="stack stack--sm">
                <p className="lead">{answer.text}</p>
                <p className="tiny">每条来源都可以点开；来源是本机知识库里的条目，不是模型生成。</p>
              </Card>

              <div className="stack stack--sm">
                {answer.sources.map((s, i) => (
                  <article className="u3-src" key={s.id}>
                    <div className="u3-src__head">
                      <span className="u3-src__tag">{sourceTag(i)}</span>
                      <span className="u3-src__title">{s.title}</span>
                    </div>
                    <p className="u3-src__snippet">{s.snippet}</p>
                    <div className="row row--between">
                      <span className="row" style={{ gap: 6 }}>
                        <span className="tag tag--plain">{KIND_LABEL[s.kind]}</span>
                        <SourceBadge kind="ref" label={s.ref} />
                      </span>
                      {s.to ? (
                        <Link className="link-btn" to={s.to}>
                          打开来源
                          <Icon name="chevron-right" size={16} />
                        </Link>
                      ) : (
                        <span className="tiny">本条没有可跳转的页面</span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <Card>
              <EmptyState
                art="card"
                title="没有找到相关记录"
                text={COPY.aiNoResult}
                actions={
                  <>
                    <Link className="btn btn--primary btn--sm" to="/scan">
                      拍照核验
                    </Link>
                    <Link className="btn btn--ghost btn--sm" to="/products">
                      查档案
                    </Link>
                  </>
                }
              />
            </Card>
          )}
        </Section>
      ) : null}

      {query && answer?.found ? (
        <Section title="追问" sub="换一个问题继续查，同样只在本机检索">
          <div className="chiprow">
            {followUps.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                className="filter"
                onClick={() => {
                  setDraft(p.q)
                  run(p.q)
                }}
              >
                {p.q}
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="带图提问" sub="本轮未接入">
        <Card className="stack stack--sm">
          <p className="muted">带图提问需要识别服务，本轮没有接入；图片不会被上传或保存。</p>
          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to="/scan">
              <Icon name="scan" size={16} />
              去拍照核验
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/translate">
              粘贴配料表翻译
            </Link>
          </div>
        </Card>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
