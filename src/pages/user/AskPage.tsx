import '../../styles/u3.css'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Notice, PageHead, SearchBar, Section, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { PRESET_QUESTIONS, answerQuestion, sourceTag, type AskAnswer, type AskSource, type SourceKind } from '../../lib/ask'
import { askAiStream, getAskStatus } from '../../lib/askService'

/**
 * 答疑 `/ask`（09 §2.14）
 * 配置了 AI 时走服务端检索增强（DeepSeek 只依据本机知识库来源作答，每条回答带 [S#] 且来源可点），支持带图提问；
 * 未配置或服务不可用时自动降级为本机确定性检索，不出现空白或裸错。
 * 无结果时输出固定话术；不显示“正在思考”打字效果。
 */

const KIND_LABEL: Record<SourceKind, string> = {
  claim: '声称',
  standard: '标准条款',
  faq: '常见问答',
  glossary: '术语',
  ingredient: '配料',
  myth: '话术',
  product: '档案',
}

const IMAGE_QUESTION = '这张包装图里的标签说了什么？'
const MAX_IMAGE_CHARS = 1_500_000

type AskView =
  | { kind: 'ai'; answer: string; sources: AskSource[]; used: number[]; model: string; streaming?: boolean }
  | { kind: 'local'; answer: AskAnswer }

async function compressForAsk(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const maxSide = 1200
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close?.()
    throw new Error('无法读取图片')
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  return canvas.toDataURL('image/jpeg', 0.8)
}

export default function AskPage() {
  const [params] = useSearchParams()
  const qParam = params.get('q') ?? ''
  const [draft, setDraft] = useState(qParam)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<AskView | null>(null)
  const [failed, setFailed] = useState('')
  const [degrade, setDegrade] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [aiReady, setAiReady] = useState(false)
  const [statusLoaded, setStatusLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState<string | null>(null)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const seqRef = useRef(0)

  useEffect(() => {
    let alive = true
    getAskStatus().then((s) => {
      if (!alive) return
      setAiReady(s.configured)
      setStatusLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [])

  const run = async (raw: string, withImage?: string) => {
    const text = raw.trim()
    const activeImage = withImage ?? undefined
    const question = text || (activeImage ? IMAGE_QUESTION : '')
    setQuery(question)
    setDegrade('')
    setFailed('')
    if (!question) {
      setView(null)
      return
    }
    const seq = ++seqRef.current
    setBusy(true)
    try {
      if (aiReady) {
        let streamed = false
        const res = await askAiStream(question, activeImage, (full) => {
          if (seq !== seqRef.current) return
          streamed = true
          setView({ kind: 'ai', answer: full, sources: [], used: [], model: '', streaming: true })
        })
        if (seq !== seqRef.current) return
        if (res.ok) {
          if (res.mode === 'ai') {
            setView({ kind: 'ai', answer: res.answer, sources: res.sources, used: res.used, model: res.model })
          } else {
            setView({ kind: 'local', answer: { found: false, text: COPY.aiNoResult, sources: [] } })
          }
          setDegrade('')
          return
        }
        if (streamed) setDegrade('答疑服务暂时中断，已切换为知识库检索。')
        setDegrade('答疑服务暂时不可用，已切换为知识库检索。')
        setView({ kind: 'local', answer: answerQuestion(question) })
        return
      }
      setView({ kind: 'local', answer: answerQuestion(question) })
    } catch (e) {
      if (seq !== seqRef.current) return
      setView(null)
      setFailed(e instanceof Error ? e.message : String(e))
    } finally {
      if (seq === seqRef.current) setBusy(false)
    }
  }

  /* 支持从结果页带 ?q= 直接检索；等配置状态返回后再决定走 AI 还是本机 */
  useEffect(() => {
    if (!qParam || !statusLoaded) return
    setDraft(qParam)
    void run(qParam)
    // 只在 URL 里的问题变化或配置状态就绪时检索一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qParam, statusLoaded])

  const clearAll = () => {
    seqRef.current += 1
    setDraft('')
    setQuery('')
    setView(null)
    setFailed('')
    setDegrade('')
    setImage(null)
    setImageError('')
    setBusy(false)
  }

  const onPickImage = async (file?: File) => {
    if (!file) return
    setImageError('')
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setImageError('只支持 JPEG / PNG / WebP 图片。')
      return
    }
    setImageBusy(true)
    try {
      const dataUrl = await compressForAsk(file)
      if (dataUrl.length > MAX_IMAGE_CHARS) {
        setImageError('这张图片压缩后仍然太大，换一张小一点的试试。')
        setImage(null)
        return
      }
      setImage(dataUrl)
    } catch {
      setImageError('这张图片读不了，换一张试试。')
      setImage(null)
    } finally {
      setImageBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const renderCited = (text: string, sources: AskSource[]): ReactNode[] => {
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
            onClick={() => document.getElementById(`ask-src-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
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

  const presets = showAll ? PRESET_QUESTIONS : PRESET_QUESTIONS.slice(0, 5)
  const followUps = PRESET_QUESTIONS.filter((p) => p.q !== query)
  const found = view ? (view.kind === 'ai' ? true : view.answer.found) : false

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow={aiReady ? 'AI 答疑 · 检索增强' : '知识库检索'}
        title="问问档案室"
        lead={
          aiReady
            ? '由 DeepSeek 依据平台知识库作答，每条回答带 [S#] 来源，可逐条点开核对。'
            : '知识库检索模式：把问题里的词和平台知识库逐条比对，命中才回答，并且每条都能点开来源。'
        }
      />

      <Notice tone="sand">
        {aiReady
          ? '点击“问一下”时，问题（和可选图片）会发送给 DeepSeek 用于作答；具体条款以引用原文为准。'
          : '提问内容仅用于本次检索，不保存、不对外公开。'}
      </Notice>

      {degrade ? <Notice tone="ochre">{degrade}</Notice> : null}

      <Card className="card--sunken">
        <MascotNote pose="magnifier" text="问得具体一点更容易命中，比如带上“蔗糖”“低钠”“每份”这样的词。" />
      </Card>

      <Section title="提问" sub={aiReady ? '回车或点“问一下”开始提问' : '回车或点“查一下”开始检索'}>
        <div className="stack">
          <SearchBar value={draft} onChange={setDraft} placeholder="如：0 蔗糖能说成无糖吗" ariaLabel="输入要检索的问题" onSubmit={() => void run(draft)} />
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={() => void run(draft)}>
              {busy ? '回答中…' : aiReady ? '问一下' : '查一下'}
              <Icon name="arrow-right" size={16} />
            </button>
            {query ? (
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={clearAll}>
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
                  disabled={busy}
                  onClick={() => {
                    setDraft(p.q)
                    void run(p.q)
                  }}
                >
                  {p.q}
                </button>
              ))}
            </div>
            <button type="button" className="link-btn" onClick={() => setShowAll((v) => !v)}>
              {showAll ? '收起' : `再看 ${PRESET_QUESTIONS.length - 5} 个`}
            </button>
          </div>
        </div>
      </Section>

      {failed ? (
        <Section title="检索出错">
          <Card>
            <ErrorState
              title="这次检索没跑成"
              text="知识库读取失败。可以重试，或改用拍照核验、查档案两条路。"
              onRetry={() => void run(query)}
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

      {query && !failed && view ? (
        <Section title="回答" sub={view.kind === 'ai' ? `提问：${query}` : `检索词：${query}`}>
          {found ? (
            <div className="stack">
              <Card className="stack stack--sm">
                {view.kind === 'ai' ? (
                  <>
                    <p className="lead u3-answer">
                      {view.streaming ? (
                        <>
                          {view.answer.replace(/\[S\d+\]/g, '')}
                          <span className="stream-cursor" aria-hidden="true" />
                        </>
                      ) : (
                        renderCited(view.answer, view.sources)
                      )}
                    </p>
                    <p className="tiny">
                      {view.streaming ? '小据正在依据检索到的来源逐句整理回答…' : '以上回答由 AI 依据下列来源整理，来源可点开核对，具体条款以引用原文为准。'}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="lead">{view.answer.text}</p>
                    <p className="tiny">每条来源都可以点开；来源来自平台知识库，可逐条核对。</p>
                  </>
                )}
              </Card>

              <div className="stack stack--sm">
                {view.kind === 'ai'
                  ? !view.streaming && view.sources.length
                    ? view.sources.map((s, i) => (
                      <article className="u3-src" key={s.id} id={`ask-src-${i + 1}`}>
                        <div className="u3-src__head">
                          <span className="u3-src__tag">{sourceTag(i)}</span>
                          <span className="u3-src__title">{s.title}</span>
                          {view.used.includes(i + 1) ? <span className="tag tag--plain">回答已引用</span> : null}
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
                    ))
                    : null
                  : view.answer.sources.map((s, i) => (
                      <article className="u3-src" key={s.id} id={`ask-src-${i + 1}`}>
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

      {query && found ? (
        <Section title="追问" sub={aiReady ? '换一个问题继续问' : '换一个问题继续查，同样检索平台知识库'}>
          <div className="chiprow">
            {followUps.slice(0, 5).map((p) => (
              <button
                key={p.id}
                type="button"
                className="filter"
                disabled={busy}
                onClick={() => {
                  setDraft(p.q)
                  void run(p.q)
                }}
              >
                {p.q}
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      {aiReady ? (
        <Section title="带图提问" sub="图片用于识别问题对象、匹配档案与条款">
          <Card className="stack stack--sm">
            <p className="muted">选一张包装或标签照片（JPEG / PNG / WebP），图片会压缩后随问题发送一次，用于识别问题对象、匹配档案与条款。</p>
            <input
              ref={fileRef}
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              aria-label="选择要提问的包装图片"
              onChange={(e) => void onPickImage(e.target.files?.[0])}
            />
            <div className="btn-row">
              <button type="button" className="btn btn--soft btn--sm" disabled={imageBusy} onClick={() => fileRef.current?.click()}>
                <Icon name="scan" size={16} />
                {imageBusy ? '处理中…' : image ? '换一张图片' : '选择图片'}
              </button>
              {image ? (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={imageBusy}
                  onClick={() => {
                    setImage(null)
                    setImageError('')
                  }}
                >
                  移除图片
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={!image || imageBusy || busy}
                onClick={() => void run(draft, image ?? undefined)}
              >
                {busy ? '回答中…' : '带图问一下'}
              </button>
            </div>
            {image ? (
              <div className="u3-ask-thumb">
                <img src={image} alt="待提问的包装图片预览" width={96} height={96} />
                <span className="tiny">已压缩到长边 1200 px 以内，约 {Math.round((image.length * 0.75) / 1024)} KB；提问时随问题发送一次，不保存。</span>
              </div>
            ) : null}
            {imageError ? <Notice tone="ochre">{imageError}</Notice> : null}
            <p className="tiny">图片用于匹配档案与条款，随问题发送一次；不填文字时默认问“{IMAGE_QUESTION}”。</p>
          </Card>
        </Section>
      ) : (
        <Section title="带图提问" sub="当前为知识库检索模式">
          <Card className="stack stack--sm">
            <p className="muted">AI 答疑配置后支持带图提问；当前可以使用拍照核验或配料表翻译。</p>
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
      )}

      <Disclaimer kind="user" />
    </div>
  )
}
