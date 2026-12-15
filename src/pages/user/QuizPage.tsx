import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u4.css'
import { Icon } from '../../components/Icons'
import { Mascot, MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { ClauseCite } from '../../components/domain'
import { Card, Disclaimer, Notice, PageHead, Section, SourceBadge, useCopy } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { buildCitation } from '../../lib/engine'
import { addQuiz, listQuiz } from '../../lib/models'
import { clauseById, quiz } from '../../lib/seed'
import { storageAvailable } from '../../lib/store'
import type { Citation } from '../../lib/types'

/**
 * 标签知识闯关 `/quiz` —— 09 §2.36
 * 12 题、约 3 分钟、可重做；选完立即判对错，答错必须给条款原文。
 * 成绩只存在本机，成绩卡不含个人信息。
 */

const KEYS = ['A', 'B', 'C', 'D']

type Phase = 'intro' | 'quiz' | 'result'

interface RefItem {
  id: string
  cite: Citation | null
}

function refsOf(ids: string[]): RefItem[] {
  return ids.map((id) => {
    const cl = clauseById.get(id)
    return { id, cite: cl ? buildCitation(cl.standard, cl.clause) : null }
  })
}

export default function QuizPage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [phase, setPhase] = useState<Phase>('intro')
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<(number | null)[]>(() => quiz.map(() => null))
  const [records, setRecords] = useState(() => listQuiz())
  const { copied, copy } = useCopy()

  const current = quiz[index]
  const chosen = answers[index]
  const answered = answers.filter((a) => a !== null).length
  const score = useMemo(() => quiz.reduce((s, q, i) => s + (answers[i] === q.answer ? 1 : 0), 0), [answers])
  const wrong = useMemo(() => quiz.map((q, i) => ({ q, i, picked: answers[i] })).filter((x) => x.picked !== x.q.answer), [answers])

  const start = () => {
    setAnswers(quiz.map(() => null))
    setIndex(0)
    setPhase('quiz')
  }

  const finish = () => {
    addQuiz(score, quiz.length)
    setRecords(listQuiz())
    setPhase('result')
    toast(`已完成知识闯关：${score}/${quiz.length} 分`)
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="知识闯关" title="标签知识闯关" lead="把标签知识做成几分钟就能做完的小题。" />
        <Card>
          <ErrorState
            title="暂时读不到数据存储"
            text="浏览器禁用了站点存储，成绩只在本页有效。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  if (!quiz.length) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="知识闯关" title="标签知识闯关" lead="题库为空时不出现入口。" />
        <Card>
          <EmptyState
            art="frame"
            title="题库暂未开放"
            text="题库更新后这里会出现入口；现在可以先看标准条款库。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/standards">
                看标准条款库
              </Link>
            }
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="知识闯关" title="标签知识闯关" lead="12 道题，每题选完立刻给解析和条款原文；可以随时重做。" />

      <Notice tone="sand">{COPY.localOnly} 成绩保存在个人空间，方便回看每一次进步。</Notice>

      {phase === 'intro' ? (
        <Card className="stack">
          <div className="row row--between">
            <h2 className="card__title">开始卡片</h2>
            <SourceBadge kind="ref" label="条款来自标准库" />
          </div>
          <div className="u4-rows">
            <div className="u4-row">
              <span className="u4-row__k">题量</span>
              <span className="u4-row__v">{quiz.length} 题</span>
            </div>
            <div className="u4-row">
              <span className="u4-row__k">大约用时</span>
              <span className="u4-row__v">3 分钟</span>
            </div>
            <div className="u4-row">
              <span className="u4-row__k">规则</span>
              <span className="u4-row__v">单选 · 可重做</span>
              <span className="u4-row__note">答错会给条款原文，不给嘲讽，也不计入任何排名。</span>
            </div>
          </div>
          <MascotNote pose="question" text="每题都挂标准条款，答完我把原文摆给你看。" />
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={start}>
              开始闯关
              <Icon name="arrow-right" size={18} />
            </button>
            <Link className="btn btn--ghost" to="/claims">
              先看声称词典
            </Link>
          </div>
        </Card>
      ) : null}

      {phase === 'quiz' && current ? (
        <Section title={`第 ${index + 1} / ${quiz.length} 题`} sub={`已作答 ${answered} 题`}>
          <div className="stack">
            <div className="quiz-dots" role="group" aria-label="题目进度">
              {quiz.map((q, i) => {
                const a = answers[i]
                const cls = a === null ? '' : a === q.answer ? ' is-right' : ' is-wrong'
                return (
                  <button
                    key={q.id}
                    type="button"
                    className={`quiz-dot${i === index ? ' is-now' : ''}${cls}`}
                    onClick={() => setIndex(i)}
                    aria-label={`第 ${i + 1} 题`}
                  >
                    {i + 1}
                  </button>
                )
              })}
            </div>

            <article className="qcard">
              <p className="quiz-q">{current.q}</p>
              <div className="quiz-opts" role="radiogroup" aria-label={current.q}>
                {current.options.map((opt, i) => {
                  const pickedThis = chosen === i
                  const isRight = i === current.answer
                  const state = chosen === null ? '' : isRight ? ' is-right' : pickedThis ? ' is-wrong' : ''
                  return (
                    <button
                      key={opt}
                      type="button"
                      className={`option${state}`}
                      role="radio"
                      aria-checked={pickedThis}
                      onClick={() => setAnswers((prev) => prev.map((a, k) => (k === index ? i : a)))}
                    >
                      <span className="option__key">{KEYS[i]}</span>
                      <span>{opt}</span>
                    </button>
                  )
                })}
              </div>

              {chosen !== null ? (
                <div className="quiz-explain">
                  <p className="tiny">
                    {chosen === current.answer ? '这一题选对了。' : `这一题的正确答案是 ${KEYS[current.answer]}。`} 解析：
                  </p>
                  <p style={{ marginTop: 4 }}>{current.explain}</p>
                  <div style={{ marginTop: 8 }}>
                    {refsOf(current.refs).map((r) =>
                      r.cite ? (
                        <ClauseCite key={r.id} cite={r.cite} />
                      ) : (
                        <p key={r.id} className="tiny">
                          引用编号 {r.id}：条款原文未收录。
                        </p>
                      ),
                    )}
                  </div>
                </div>
              ) : null}

              <div className="btn-row" style={{ marginTop: 16 }}>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
                  <Icon name="arrow-left" size={18} />
                  上一题
                </button>
                {index < quiz.length - 1 ? (
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setIndex((i) => Math.min(quiz.length - 1, i + 1))}>
                    下一题
                    <Icon name="arrow-right" size={18} />
                  </button>
                ) : (
                  <button type="button" className="btn btn--primary btn--sm" onClick={finish}>
                    看结果
                    <Icon name="arrow-right" size={18} />
                  </button>
                )}
              </div>
            </article>

            <p className="tiny">也可以直接点上面的题号跳题；没作答的题在结果里按答错处理。</p>
          </div>
        </Section>
      ) : null}

      {phase === 'result' ? (
        <>
          <Section title="本次结果" sub={`答对 ${score} / ${quiz.length} 题`}>
            <Card className="stack stack--sm">
              <div className="row row--between">
                <h2 className="card__title">
                  答对 {score} 题 · 共 {quiz.length} 题
                </h2>
                <SourceBadge kind="ref" label="个人记录" />
              </div>
              <p className="muted">
                {wrong.length ? `还有 ${wrong.length} 题可以回看条款原文。` : '全部答对，条款原文还可以再读一遍。'}
              </p>
              <div className="btn-row">
                <button type="button" className="btn btn--primary btn--sm" onClick={start}>
                  <Icon name="refresh" size={18} />
                  重做一遍
                </button>
                <button type="button" className="btn btn--soft btn--sm" onClick={() => setPhase('intro')}>
                  回到开始卡片
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => copy(`食安有据 · 标签知识闯关：答对 ${score} / ${quiz.length} 题`)}>
                  <Icon name="copy" size={18} />
                  {copied ? '已复制' : '复制成绩'}
                </button>
              </div>
            </Card>
          </Section>

          <Section title="成绩卡" sub="不含个人信息，可保存或分享">
            <div className="sharecard">
              <div className="sharecard__top">
                <div>
                  <div className="sharecard__title">标签知识闯关</div>
                  <p className="tiny">食安有据 · Food-Verified</p>
                </div>
                <Mascot pose="card" size={72} />
              </div>
              <div className="u4-big">
                {score} / {quiz.length}
                <span className="u4-big__u">答对题数</span>
              </div>
              <p className="tiny" style={{ marginTop: 8 }}>
                每题解析都挂标准条款；本卡不含昵称、档案与任何个人数据。
              </p>
              <p className="disclaimer" style={{ marginTop: 10 }}>
                {COPY.userDisclaimer}
              </p>
            </div>
          </Section>

          {wrong.length ? (
            <Section title="错题回顾" sub="每题都附条款原文">
              <div className="stack">
                {wrong.map(({ q, i, picked }) => (
                  <div key={q.id} className="quiz-review">
                    <div className="quiz-review__q">
                      {i + 1}. {q.q}
                    </div>
                    <p className="tiny">
                      你的选择：{picked === null ? '未作答' : `${KEYS[picked]} ${q.options[picked]}`} · 正确答案：{KEYS[q.answer]} {q.options[q.answer]}
                    </p>
                    <p className="muted">{q.explain}</p>
                    {refsOf(q.refs).map((r) =>
                      r.cite ? (
                        <ClauseCite key={r.id} cite={r.cite} />
                      ) : (
                        <p key={r.id} className="tiny">
                          引用编号 {r.id}：条款原文未收录。
                        </p>
                      ),
                    )}
                  </div>
                ))}
              </div>
            </Section>
          ) : null}
        </>
      ) : null}

      <Section title="答题成绩记录" sub="保存在你的个人空间">
        {records.length ? (
          <div className="list">
            {records.slice(0, 8).map((r) => (
              <div key={r.id} className="list__item">
                <span className="list__main">
                  <span className="list__title">
                    答对 {r.score} / {r.total} 题
                  </span>
                  <span className="list__sub">{new Date(r.at).toLocaleString('zh-CN')}</span>
                </span>
                <span className="tag tag--plain">个人</span>
              </div>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="board"
              title="还没有成绩记录"
              text="做完一遍闯关，成绩会出现在这里。"
              actions={
                <button type="button" className="btn btn--primary btn--sm" onClick={start}>
                  开始闯关
                </button>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="接下来">
        <div className="btn-row">
          <Link className="btn btn--soft" to="/standards">
            看标准条款库
          </Link>
          <Link className="btn btn--ghost" to="/myths">
            看话术拆解
          </Link>
        </div>
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
