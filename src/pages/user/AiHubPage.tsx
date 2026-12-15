import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/aihub.css'
import { FeatureIcon, Icon, type FeatureIconName } from '../../components/Icons'
import { Mascot, MascotNote } from '../../components/Mascot'
import { Card, Notice, PageHead } from '../../components/ui'
import { streamMascot, type ChatHistoryItem, type ChatSource } from '../../lib/chatService'
import { readKV, removeKV, uid, writeKV } from '../../lib/store'

/**
 * 独立 AI 工作台 `/ai`
 * - 整页对话：多轮流式回答、[S#] 来源可点、追问建议与下一步入口；
 * - 结合本机身体参考与今日/近 7 天饮食汇总（只发送汇总数字，不含姓名）；
 * - 支持快捷提问、清空对话与本地历史保留（ai:hub:user）。
 */

const STORE_KEY = 'ai:hub:user'
const MAX_MESSAGES = 30
const MAX_INPUT = 500

interface HubMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: number
  source?: 'ai' | 'local'
  sources?: ChatSource[]
  used?: number[]
  suggestions?: string[]
  actions?: { label: string; to: string }[]
  streaming?: boolean
}

const QUICK_PROMPTS = [
  '番茄的嘌呤和 GI 是多少？',
  '0 蔗糖能说成无糖吗？',
  '无糖需要满足什么条件？',
  '今天下一餐怎么搭配？',
  '怎么看懂配料表前三位？',
  '拍照核验怎么用？',
]

const CAPABILITIES: { to: string; icon: FeatureIconName; title: string; text: string }[] = [
  { to: '/scan', icon: 'camera', title: '拍照读标签', text: '拍正面、配料表与营养表，自动识别填入。' },
  { to: '/ask', icon: 'booklet', title: 'AI 答疑档案室', text: '带 [S#] 来源引用的标签与标准问答。' },
  { to: '/analysis', icon: 'chart', title: 'AI 个性化分析', text: '结合身体参考与饮食日记看今日对照。' },
  { to: '/foods', icon: 'apple', title: '食物数据速查', text: '成分表、GI 分级与嘌呤一并查。' },
  { to: '/shops', icon: 'shop', title: '商家公示', text: '对照良心食品小作坊的配料、营养表与自查。' },
  { to: '/claims', icon: 'tag', title: '声称词典', text: '19 条声称的条件、条款与四态结论。' },
]

function stripCitations(text: string): string {
  return text.replace(/\[S\d+\]/g, '')
}

function loadMessages(): HubMessage[] {
  const raw = readKV<unknown>(STORE_KEY, [])
  if (!Array.isArray(raw)) return []
  const out: HubMessage[] = []
  for (const item of raw.slice(-MAX_MESSAGES)) {
    if (!item || typeof item !== 'object') continue
    const m = item as Partial<HubMessage>
    if ((m.role !== 'user' && m.role !== 'assistant') || typeof m.text !== 'string' || !m.text.trim()) continue
    out.push({
      id: typeof m.id === 'string' && m.id ? m.id : uid(),
      role: m.role,
      text: m.text,
      at: typeof m.at === 'number' ? m.at : Date.now(),
      ...(m.source === 'ai' || m.source === 'local' ? { source: m.source } : {}),
      ...(Array.isArray(m.sources) ? { sources: m.sources } : {}),
      ...(Array.isArray(m.used) ? { used: m.used } : {}),
      ...(Array.isArray(m.suggestions) ? { suggestions: m.suggestions.filter((s) => typeof s === 'string') } : {}),
      ...(Array.isArray(m.actions) ? { actions: m.actions.filter((a) => a && typeof a.label === 'string' && typeof a.to === 'string') } : {}),
    })
  }
  return out
}

function saveMessages(list: HubMessage[]): void {
  try {
    const clean = list.slice(-MAX_MESSAGES).map((m) => ({
      id: m.id,
      role: m.role,
      text: m.text,
      at: m.at,
      ...(m.source ? { source: m.source } : {}),
      ...(m.sources ? { sources: m.sources } : {}),
      ...(m.used ? { used: m.used } : {}),
      ...(m.suggestions ? { suggestions: m.suggestions } : {}),
      ...(m.actions ? { actions: m.actions } : {}),
    }))
    writeKV(STORE_KEY, clean)
  } catch {
    /* 存储不可用时只保留本次会话 */
  }
}

function localFactLines(): string[] {
  const profile = readKV<{ members?: { heightCm?: number | null; weightKg?: number | null }[] }>('profile', { members: [] })
  const members = Array.isArray(profile.members) ? profile.members : []
  const hasBody = members.some((m) => m.heightCm !== null && m.heightCm !== undefined && m.weightKg !== null && m.weightKg !== undefined)
  const history = readKV<unknown[]>('history', [])
  const favorites = readKV<unknown[]>('favorites', [])
  const diaryDates = readKV<unknown[]>('diary:dates', [])
  const recent = readKV<unknown[]>('recent:ingredients', [])
  const d = new Date()
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const diary = readKV<{ meals?: { items?: { kcal?: number }[] }[] }>(`diary:${today}`, { meals: [] })
  const items = (Array.isArray(diary.meals) ? diary.meals : []).flatMap((m) => (m && Array.isArray(m.items) ? m.items : []))
  const kcal = Math.round(items.reduce((sum, it) => sum + (typeof it?.kcal === 'number' ? it.kcal : 0), 0))
  return [
    hasBody ? '已结合身高体重参考' : '未填身高体重，按通用模式回答',
    items.length ? `今日饮食记录 ${items.length} 条（约 ${kcal} kcal）` : '今日饮食记录 0 条',
    `核验历史 ${Array.isArray(history) ? history.length : 0} 条`,
    `我的收藏 ${Array.isArray(favorites) ? favorites.length : 0} 件`,
    `饮食记录累计 ${Array.isArray(diaryDates) ? diaryDates.length : 0} 天 · 最近查过 ${Array.isArray(recent) ? recent.length : 0} 个词条`,
  ]
}

export default function AiHubPage() {
  const [messages, setMessages] = useState<HubMessage[]>(() => loadMessages())
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const threadRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  useEffect(() => {
    const el = threadRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  const facts = useMemo(localFactLines, [])

  const renderCited = (text: string, sources: ChatSource[]): ReactNode[] => {
    const out: ReactNode[] = []
    const re = /\[S(\d+)\]/g
    let last = 0
    let m: RegExpExecArray | null
    let k = 0
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) out.push(text.slice(last, m.index))
      const n = Number(m[1])
      if (n >= 1 && n <= sources.length) {
        const target = n
        out.push(
          <button
            key={`cite-${k++}`}
            type="button"
            className="u3-cite"
            aria-label={`查看来源 S${target}`}
            onClick={() => document.getElementById(`aihub-src-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
          >
            [S{target}]
          </button>,
        )
      } else {
        out.push(m[0])
      }
      last = m.index + m[0].length
    }
    if (last < text.length) out.push(text.slice(last))
    return out
  }

  const runSend = async (raw: string, base: HubMessage[]) => {
    const text = raw.trim().slice(0, MAX_INPUT)
    if (!text || busy) return
    const userMsg: HubMessage = { id: uid(), role: 'user', text, at: Date.now() }
    const assistantId = uid()
    const placeholder: HubMessage = { id: assistantId, role: 'assistant', text: '', at: Date.now(), source: 'ai', streaming: true }
    const history: ChatHistoryItem[] = base
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.text }))
      .filter((m) => m.content.trim())

    const nextBase = [...base, userMsg, placeholder].slice(-MAX_MESSAGES)
    setMessages(nextBase)
    setBusy(true)
    try {
      let context: unknown = null
      try {
        const mod = await import('../../lib/mascotContext')
        context = mod.buildMascotContext()
      } catch {
        context = null
      }
      const res = await streamMascot(text, { history, context, page: '/ai', role: 'user' }, (full) => {
        if (!aliveRef.current) return
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, streaming: true, text: full } : m)))
      })
      if (!aliveRef.current) return
      let finalMsg: HubMessage
      if (res.ok) {
        const d = res.data
        finalMsg = {
          id: assistantId,
          role: 'assistant',
          text: d.reply,
          at: Date.now(),
          source: d.source,
          used: d.used,
          sources: d.sources,
          suggestions: d.suggestions,
          actions: d.actions,
        }
      } else {
        const partial = stripCitations(nextBase.find((m) => m.id === assistantId)?.text ?? '').trim()
        const failText =
          res.reason === 'timeout'
            ? '这次回复慢了一点，可以再问一次，或先从下面的入口继续。'
            : '网络开小差了，可以再问一次，或先点下面的入口。'
        finalMsg = {
          id: assistantId,
          role: 'assistant',
          text: partial ? `${partial}\n\n${failText}` : failText,
          at: Date.now(),
          source: 'local',
          suggestions: ['番茄的嘌呤和 GI 是多少？', '无糖需要满足什么条件？', '配料表前三位怎么看？', '低钠的阈值是多少？', '今天下一餐怎么搭配？'],
          actions: [
            { label: '去食物库', to: '/foods' },
            { label: '打开答疑页', to: '/ask' },
          ],
        }
      }
      const merged = [...base, userMsg, finalMsg].slice(-MAX_MESSAGES)
      setMessages(merged)
      saveMessages(merged)
    } finally {
      if (aliveRef.current) setBusy(false)
    }
  }

  const send = async (raw: string) => {
    const text = raw.trim()
    if (!text || busy) return
    setInput('')
    await runSend(text, messages)
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void send(input)
  }

  const clearChat = () => {
    setMessages([])
    setInput('')
    removeKV(STORE_KEY)
    window.setTimeout(() => inputRef.current?.focus(), 50)
  }

  const hasThread = messages.length > 0

  return (
    <div className="stack stack--lg aihub">
      <PageHead
        eyebrow="小据 AI 工作台"
        title="把小据叫到整页来聊"
        lead="查食物数据、读配料与营养表、核对声称条件、结合个人饮食记录聊今天怎么搭配；每条带来源的回答都可以点开原文。"
      />

      <div className="aihub__layout">
        <section className="aihub__main stack" aria-label="小据 AI 对话">
          <Card className="aihub__threadcard stack stack--sm">
            <div className="aihub__threadhead">
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <div className="aihub__avatar" aria-hidden="true">
                  <Mascot pose="wave" size={46} />
                </div>
                <div>
                  <strong>小据 AI 助手</strong>
                  <p className="tiny">流式回答 · 可点来源 · 结合个人记录（只发送汇总数字）</p>
                </div>
              </div>
              {hasThread ? (
                <button type="button" className="link-btn" onClick={clearChat} disabled={busy}>
                  清空对话
                </button>
              ) : null}
            </div>

            {hasThread ? (
              <div className="aihub__thread" ref={threadRef} aria-live="polite">
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className="aihub__msg aihub__msg--user">
                      <div className="aihub__bubble aihub__bubble--user">{m.text}</div>
                    </div>
                  ) : (
                    <div key={m.id} className="aihub__msg aihub__msg--assistant">
                      <div className="aihub__avatar aihub__avatar--sm" aria-hidden="true">
                        <Mascot pose="card" size={34} />
                      </div>
                      <div className="aihub__bubble aihub__bubble--assistant stack stack--sm">
                        <div className="aihub__reply">
                          {m.streaming ? (
                            <>
                              {stripCitations(m.text)}
                              <span className="aihub__cursor" aria-hidden="true" />
                            </>
                          ) : (
                            renderCited(m.text, m.sources ?? [])
                          )}
                        </div>
                        {!m.streaming && m.sources?.length ? (
                          <div className="aihub__sources">
                            {m.sources.map((s, i) => (
                              <div key={`${m.id}-src-${i}`} id={`aihub-src-${i + 1}`} className="aihub__source">
                                <span className="aihub__source-no">S{i + 1}</span>
                                <div className="stack" style={{ gap: 2 }}>
                                  <strong className="tiny">{s.title}</strong>
                                  {s.snippet ? <span className="tiny">{s.snippet}</span> : null}
                                  <span className="tiny aihub__source-meta">
                                    {s.ref}
                                    {s.to ? (
                                      <>
                                        {' · '}
                                        <Link className="link-btn" to={s.to}>
                                          打开入口
                                        </Link>
                                      </>
                                    ) : null}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        {!m.streaming && m.source ? (
                          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <span className="tag tag--plain">{m.source === 'ai' ? '小据 AI 生成' : '知识库回答'}</span>
                          </div>
                        ) : null}
                        {!m.streaming && m.suggestions?.length ? (
                          <div className="aihub__sugg">
                            <span className="tiny">可以接着问：</span>
                            <div className="chiprow">
                              {m.suggestions.map((s) => (
                                <button key={s} type="button" className="filter" disabled={busy} onClick={() => void send(s)}>
                                  {s}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {!m.streaming && m.actions?.length ? (
                          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                            {m.actions.map((a) => (
                              <Link key={`${m.id}-${a.to}`} className="btn btn--soft btn--sm" to={a.to}>
                                {a.label}
                                <Icon name="arrow-right" size={15} />
                              </Link>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ),
                )}
              </div>
            ) : (
              <div className="aihub__welcome stack stack--sm">
                <div className="aihub__welcome-mascot" aria-hidden="true">
                  <Mascot pose="magnifier" size={96} />
                </div>
                <h2 className="card__title">从一句话开始</h2>
                <p className="muted">不用先填身体数据也能提问：查某样食物的成分、GI 或嘌呤，问某个标签说法要满足什么条件，或者让我读一段配料表。</p>
                <div className="chiprow" style={{ justifyContent: 'center' }}>
                  {QUICK_PROMPTS.map((p) => (
                    <button key={p} type="button" className="filter" onClick={() => void send(p)}>
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form className="aihub__composer" onSubmit={onSubmit}>
              <textarea
                ref={inputRef}
                className="input aihub__input"
                value={input}
                rows={2}
                maxLength={MAX_INPUT}
                placeholder="问点什么：番茄的嘌呤和 GI 是多少？0 蔗糖能说成无糖吗？"
                aria-label="向小据提问"
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void send(input)
                  }
                }}
              />
              <div className="aihub__composer-foot">
                <span className="tiny">{input.length}/{MAX_INPUT} · Enter 发送，Shift+Enter 换行</span>
                <div className="row" style={{ gap: 8 }}>
                  {hasThread ? (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={clearChat} disabled={busy}>
                      清空
                    </button>
                  ) : null}
                  <button type="submit" className="btn btn--primary btn--sm" disabled={busy || !input.trim()}>
                    {busy ? '小据回答中…' : '发送'}
                    <Icon name="arrow-right" size={16} />
                  </button>
                </div>
              </div>
            </form>
          </Card>

          <div className="aihub__prompts">
            {QUICK_PROMPTS.map((p) => (
              <button key={p} type="button" className="filter" disabled={busy} onClick={() => void send(p)}>
                {p}
              </button>
            ))}
          </div>
        </section>

        <aside className="aihub__side stack stack--sm" aria-label="AI 能力与说明">
          <Card className="card--sunken stack stack--sm">
            <MascotNote pose="think" size={72} text="我会先翻平台资料、食物数据和知识库，再结合你的个人记录回答；没把握的数字不会乱写。" />
          </Card>

          <Card className="stack stack--sm">
            <h2 className="card__title">已经结合的数据</h2>
            <ul className="aihub__facts">
              {facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <div className="btn-row">
              <Link className="btn btn--soft btn--sm" to="/profile">
                身体档案
              </Link>
              <Link className="btn btn--ghost btn--sm" to="/diary">
                饮食日记
              </Link>
            </div>
          </Card>

          <Card className="stack stack--sm">
            <h2 className="card__title">小据还能帮你</h2>
            <div className="aihub__caps">
              {CAPABILITIES.map((c) => (
                <Link key={c.to + c.title} to={c.to} className="aihub__cap">
                  <FeatureIcon name={c.icon} size={30} />
                  <span className="stack" style={{ gap: 2 }}>
                    <strong>{c.title}</strong>
                    <span className="tiny">{c.text}</span>
                  </span>
                </Link>
              ))}
            </div>
          </Card>

          <Notice tone="sand">对话内容保存在个人空间；回答里的数值与条款以平台资料与来源原文为准。</Notice>
        </aside>
      </div>
    </div>
  )
}
