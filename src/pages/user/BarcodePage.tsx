import '../../styles/u3.css'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { ArchiveCard } from '../../components/domain'
import { Card, Disclaimer, Field, Notice, PageHead, Section, SourceBadge } from '../../components/ui'
import { COPY } from '../../lib/copy'
import { demoProducts } from '../../lib/seed'

/**
 * 条码扫描 `/scan/barcode`（09 §2.18）
 * 本轮未接入条码库与摄像头识别：如实说明，不伪造查询结果。
 * 提供手动输入 8–14 位条码（只做格式校验）+ 示例入口 + 拍照核验入口。
 */

const BAR_HEIGHTS = [22, 34, 18, 40, 26, 14, 36, 30, 20, 44, 16, 28, 38, 24, 32, 18, 42, 26, 20, 34, 16, 30]

export default function BarcodePage() {
  const [code, setCode] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [badInput, setBadInput] = useState('')

  const submit = () => {
    const raw = code.trim()
    if (!raw) {
      setSubmitted('')
      setBadInput('')
      return
    }
    if (!/^\d{8,14}$/.test(raw)) {
      setSubmitted('')
      setBadInput(raw)
      return
    }
    setBadInput('')
    setSubmitted(raw)
  }

  return (
    <div className="stack stack--lg">
      <PageHead eyebrow="条码" title="扫条码" lead="本轮未接入条码库，也没有接入摄像头识别：输入条码不会查到商品，也不会给出结论。" />

      <Notice tone="ochre">本轮未接入条码库。条码只是一串数字，要核对标签信息，还需要配料表和营养成分表。</Notice>

      <Card className="card--sunken">
        <MascotNote pose="question" text="没有条码库，我不能凭一串数字告诉你这是什么。拍包装或手动录入，我照样能核验。" />
      </Card>

      <Section title="取景" sub="摄像头取景本轮未接入，也不申请摄像头权限">
        <div className="u3-view">
          <div className="u3-view__bars" aria-hidden="true">
            {BAR_HEIGHTS.map((h, i) => (
              <span key={i} style={{ height: h }} />
            ))}
          </div>
          <strong>摄像头取景未接入</strong>
          <span className="tiny">本轮不做条码识别，也不申请摄像头权限。直接看包装上的数字，或走拍照核验。</span>
        </div>
      </Section>

      <Section title="手动输入条码" sub="8–14 位数字；只做格式校验，不查库">
        <Card className="stack">
          <Field label="条码" htmlFor="bc-code" hint="常见为 8 位、12 位、13 位或 14 位数字">
            <input
              id="bc-code"
              className="input num"
              inputMode="numeric"
              value={code}
              placeholder="如：6901234567892"
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  submit()
                }
              }}
            />
          </Field>
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={submit}>
              校验格式
              <Icon name="arrow-right" size={16} />
            </button>
            <Link className="btn btn--soft btn--sm" to="/scan">
              <Icon name="scan" size={16} />
              去拍照核验
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/scan/review">
              手动录入标签
            </Link>
          </div>

          {badInput ? (
            <ErrorState
              title="这不是一串条码数字"
              text="条码应为 8–14 位纯数字。请照包装上印的数字重输，或直接拍照核验。"
              onRetry={() => {
                setBadInput('')
                setCode('')
              }}
              retryLabel="重新输入"
              detail={`输入内容：${badInput}`}
            />
          ) : null}

          {submitted ? (
            <Card className="card--flat stack stack--sm">
              <div className="row row--between">
                <span className="tiny">已输入条码</span>
                <span className="num">{submitted}</span>
              </div>
              <p className="muted">格式没问题。本轮没有条码库，无法凭这串数字查到商品，也不会给出任何结论。</p>
              <p className="tiny">下一步：拍正面、配料表、营养成分表，或手动录入标签信息。</p>
            </Card>
          ) : null}
        </Card>
      </Section>

      <Section title="示例入口" sub="示例商品没有条码字段，只用来演示结果页长什么样">
        <div className="stack stack--sm">
          {demoProducts.slice(0, 3).map((p, i) => (
            <ArchiveCard key={p.id} product={p} no={`A-${1023 + i}`} to={`/result/${p.id}`} claimCount={p.claims.length} />
          ))}
          <p className="tiny">
            {COPY.demoNote} <SourceBadge kind="demo" />
          </p>
        </div>
      </Section>

      <Section title="没有条码库时能做什么" sub="三条路都能到同一个结果页">
        <Card className="stack stack--sm">
          <p className="muted">拍照核验：正面、配料表、营养成分表各一张，只拍一张也行。</p>
          <p className="muted">手动录入：品名、配料、营养、声称逐项填，不强制任何字段。</p>
          <p className="muted">扫商家公示码：商家自查公示页，同样用这套规则重新判定。</p>
          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to="/m?d=demo-1">
              看公示页示例
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/products">
              查档案库
            </Link>
          </div>
        </Card>
      </Section>

      {!submitted && !badInput ? (
        <Card>
          <EmptyState
            art="frame"
            title="还没有输入条码"
            text="本轮未接入条码库，条码只做格式校验。真正要核对的是包装上的配料表和营养成分表。"
            actions={
              <Link className="btn btn--primary btn--sm" to="/scan">
                去拍照核验
              </Link>
            }
          />
        </Card>
      ) : null}

      <Disclaimer kind="user" />
    </div>
  )
}
