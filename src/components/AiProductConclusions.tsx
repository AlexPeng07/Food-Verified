import { useEffect, useMemo, useRef, useState } from 'react'
import '../styles/interpret.css'
import { VerdictBar } from './domain'
import { Card } from './ui'
import { interpretCacheKey, makeLocalResult, type InterpretResult } from '../lib/interpret'
import { readCachedInterpret, requestInterpretStream } from '../lib/interpretService'
import type { ProductData, ProductEvaluation } from '../lib/types'

/**
 * 逐条结论：
 * - 有标签声称时：展示逐条规则判定（VerdictBar）；
 * - 未标示声称时：调用 /api/interpret 按配料表与营养成分表生成逐条解读；
 *   首屏先展示本机确定性解读，AI 返回后替换并缓存，任何失败都不会出现空白。
 */
export function ProductConclusions({
  product,
  evaluation,
  showNext = true,
}: {
  product: ProductData
  evaluation: ProductEvaluation
  showNext?: boolean
}) {
  if (evaluation.claims.length) {
    return (
      <div className="stack">
        {evaluation.claims.map((c) => (
          <VerdictBar key={c.claimText} ev={c} showNext={showNext} />
        ))}
      </div>
    )
  }
  return <InterpretedConclusions product={product} />
}

function InterpretedConclusions({ product }: { product: ProductData }) {
  const key = useMemo(() => interpretCacheKey(product), [product])
  const productRef = useRef(product)
  productRef.current = product
  const [result, setResult] = useState<InterpretResult>(() => readCachedInterpret(product) ?? makeLocalResult(product))
  const [busy, setBusy] = useState(false)
  const [streamText, setStreamText] = useState('')
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    const p = productRef.current
    const cached = readCachedInterpret(p)
    if (cached) {
      setResult(cached)
      return () => {
        aliveRef.current = false
      }
    }
    const local = makeLocalResult(p)
    setResult(local)
    setBusy(true)
    setStreamText('')
    requestInterpretStream(p, {
      onDelta: (full) => {
        if (aliveRef.current) setStreamText(full)
      },
    })
      .then((res) => {
        if (aliveRef.current) setResult(res)
      })
      .catch(() => {
        if (aliveRef.current) setResult(local)
      })
      .finally(() => {
        if (aliveRef.current) {
          setBusy(false)
          setStreamText('')
        }
      })
    return () => {
      aliveRef.current = false
    }
  }, [key])

  const regen = async () => {
    setBusy(true)
    setStreamText('')
    try {
      const res = await requestInterpretStream(productRef.current, {
        refresh: true,
        onDelta: (full) => {
          if (aliveRef.current) setStreamText(full)
        },
      })
      if (aliveRef.current) setResult(res)
    } finally {
      if (aliveRef.current) {
        setBusy(false)
        setStreamText('')
      }
    }
  }

  return (
    <div className="ai-concl stack stack--sm">
      <div className="ai-concl__head">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="tag tag--moss">小据逐条解读</span>
          <span className="tag tag--plain">{result.source === 'ai' ? 'AI 生成' : '即时解读'}</span>
          {busy ? <span className="tiny">正在结合标签信息生成更细致的解读…</span> : null}
        </div>
        {!busy ? (
          <button type="button" className="link-btn" onClick={() => void regen()}>
            重新生成
          </button>
        ) : null}
      </div>
      {busy && streamText ? (
        <div className="ai-concl__stream" role="status" aria-live="polite">
          <p>
            {streamText}
            <span className="stream-cursor" aria-hidden="true" />
          </p>
        </div>
      ) : null}
      <p className="ai-concl__overview">{result.overview}</p>
      <div className="stack stack--sm">
        {result.items.map((it, i) => (
          <Card key={`${it.title}-${i}`} className="card--flat ai-concl__item stack stack--sm">
            <div className="row row--between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <strong className="ai-concl__title">
                <span className="num">{String(i + 1).padStart(2, '0')}</span> {it.title}
              </strong>
              <span className="tiny">{it.basis}</span>
            </div>
            <p className="ai-concl__text">{it.text}</p>
          </Card>
        ))}
      </div>
      <p className="tiny">以上解读依据标签配料表与营养成分表原文生成，可对照包装实物阅读。</p>
    </div>
  )
}
