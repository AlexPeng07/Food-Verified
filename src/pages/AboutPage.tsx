import { Link } from 'react-router-dom'
import { OUTCOME_LABEL, StateBadge, type Outcome } from '../components/Icons'
import { Mascot, type MascotPose } from '../components/Mascot'
import { Card, Disclaimer, Section } from '../components/ui'
import { COPY } from '../lib/copy'
import {
  archiveProducts,
  claims,
  claimsUpdatedAt,
  demoProducts,
  foodReferenceLicense,
  foodReferenceSource,
  giSource,
  growthBmiSource,
  hasDraftRules,
  mediansLicense,
  mediansNoteText,
  purineSource,
  standards,
  standardsUpdatedAt,
} from '../lib/seed'

const FOUR_STATES: { outcome: Outcome; pose: MascotPose; text: string }[] = [
  { outcome: 'meets', pose: 'wave', text: '标签标示值满足该声称在标准里的条件。' },
  { outcome: 'not_meets', pose: 'alert', text: '标签标示值或配料与该声称冲突。只指出冲突，不评价产品。' },
  { outcome: 'insufficient_evidence', pose: 'question', text: '缺数据，无法判断。缺什么写什么，不补 0、不猜测。' },
  { outcome: 'needs_check', pose: 'think', text: '数值满足，但还有附加条件需要核对。' },
]

const NOT_DOING = [
  '不出“合格 / 达标 / 认证 / 安全 / 放心吃”这类结论。',
  '不补 0：标签没写的项一律显示“未标示”。',
  '不做健康判定，不替代监管、医生或营养师。',
  '不把参考值说成标签标示值。',
  '不编造标准条款、来源链接或生效日期。',
]

/**
 * 关于与免责 `/about` —— 方法论、四态、标准版本、数据来源与许可、小据设定
 */
export default function AboutPage() {
  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--moss">关于</span>
        <h1>我们怎么判</h1>
        <p className="lead">食安有据只做一件事：把包装上的一句话，拆成可以核对的条件，再把条款摆出来。</p>
      </header>

      <Section title="四步" sub="每一步都能在页面上看到">
        <div className="grid grid--4">
          {[
            { n: '01', t: '读标签', d: '拍照、手动录入、扫商家码或从档案库选，四条路到同一个结果页。' },
            { n: '02', t: '归一化', d: '按份标示的先折算到每 100 g(mL)；折算不了就写“证据不足”。' },
            { n: '03', t: '逐条判定', d: '每条声称绑定一条规则，输出四态之一，并附标准号、条款、生效日。' },
            { n: '04', t: '留痕', d: '页面底部写明判定基准日、规则版本与数据来源。' },
          ].map((s) => (
            <Card key={s.n} className="stack stack--sm">
              <span className="num tiny">{s.n}</span>
              <strong className="card__title">{s.t}</strong>
              <p className="card__sub">{s.d}</p>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="四态" sub="只有这四种说法">
        <div className="grid grid--2">
          {FOUR_STATES.map((s) => (
            <Card key={s.outcome} className="row" style={{ alignItems: 'flex-start', gap: 14 }}>
              <StateBadge outcome={s.outcome} size={40} />
              <div className="stack stack--sm" style={{ flex: 1 }}>
                <strong>{OUTCOME_LABEL[s.outcome]}</strong>
                <p className="muted">{s.text}</p>
              </div>
              <div style={{ flex: 'none', width: 64 }}>
                <Mascot pose={s.pose} size={64} sticker={false} />
              </div>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="我们不做的事" sub="边界比功能更重要">
        <Card>
          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            {NOT_DOING.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Card>
      </Section>

      <Section title="标准版本" sub={`核对日期 ${standardsUpdatedAt}`} more="标准条款库" moreTo="/standards">
        <div className="table-scroll">
          <table className="gridtable">
            <thead>
              <tr>
                <th>标准号</th>
                <th>名称</th>
                <th>状态</th>
                <th>发布</th>
                <th>实施</th>
                <th>来源</th>
              </tr>
            </thead>
            <tbody>
              {standards.map((s) => (
                <tr key={s.code}>
                  <td className="num">{s.code}</td>
                  <td>{s.name}</td>
                  <td>
                    <span className={`tag ${s.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>{s.status === 'current' ? '现行' : '未实施'}</span>
                  </td>
                  <td className="num">{s.published}</td>
                  <td className="num">{s.effective}</td>
                  <td>{s.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="tiny" style={{ marginTop: 8 }}>
          2025 版两份标准 2027-03-16 实施，页面只作改版预览，不用于判定今天的产品。
        </p>
      </Section>

      <Section title="数据来源与许可" sub="只写能查到的出处">
        <div className="grid grid--2">
          <Card className="card--flat stack stack--sm">
            <strong>食物参考库</strong>
            <p className="tiny">来源：{foodReferenceSource}</p>
            <p className="tiny">{foodReferenceLicense}</p>
          </Card>
          <Card className="card--flat stack stack--sm">
            <strong>品类中位数</strong>
            <p className="tiny">{mediansLicense}</p>
            <p className="tiny">{mediansNoteText}</p>
          </Card>
          <Card className="card--flat stack stack--sm">
            <strong>GI 与嘌呤</strong>
            <p className="tiny">GI：{giSource}</p>
            <p className="tiny">嘌呤：{purineSource}</p>
          </Card>
          <Card className="card--flat stack stack--sm">
            <strong>生长曲线</strong>
            <p className="tiny">{growthBmiSource}</p>
            <p className="tiny">仅用于身高体重记录参考，不作诊断。</p>
          </Card>
        </div>
      </Section>

      <Section title="小据" sub="档案室里的核对助手">
        <Card className="stack">
          <div className="mascot-slot">
            <div style={{ flex: 'none', width: 120 }}>
              <Mascot pose="magnifier" size={120} />
            </div>
            <div className="bubble" style={{ marginBottom: 10 }}>
              我是折角吊牌的身体，头上是苔绿蝴蝶结和一棵嫩芽，斜挎一个棕色小包，手里常拿着放大镜。
            </div>
          </div>
          <p className="muted">
            四种表情对应四种结论：点头、举手提醒、歪头问号、托腮看放大镜。我只在你需要的时候出现，不抢文字的位置。
          </p>
        </Card>
      </Section>

      <Section title="本机数据" sub="没有账号，也没有服务端">
        <Card className="stack stack--sm">
          <p className="muted">{COPY.localOnly}</p>
          <p className="muted">草稿、核验历史、清单、日记、商家产品与版本记录都存在浏览器里，可以在“我的”里导出备份。</p>
          <div>
            <Link className="btn btn--soft btn--sm" to="/me">
              去导出 / 导入
            </Link>
          </div>
        </Card>
      </Section>

      <Section title="演示版限制与反馈" sub="哪里能用，哪里还只是演示">
        <Card className="stack stack--sm">
          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            <li>拍照识别是可选加速器：配置识别服务后，在“确认标签信息”页点“识别并填入”可把照片转录成字段草稿（照片只用于本次转录，不保存）；未配置或识别失败时照样手动录入。答疑在配置后由 DeepSeek 只依据本机知识库来源作答并校验引用；未配置或服务不可用时自动降级为本机检索。</li>
            <li>
              {hasDraftRules
                ? '规则库仍有待核验的 draft 规则，相关结论仅供参考，不构成合规认证或法律意见。'
                : `规则库共 ${claims.length} 条，已按标准原文逐条核对（核对日期 ${claimsUpdatedAt}）；所有结论仅供参考，不构成合规认证或法律意见。`}
            </li>
            <li>没有服务端账号：草稿、历史、产品与版本只保存在这台设备的浏览器里。</li>
            <li>
              档案库包含 {archiveProducts.length} 组用户提供的商品图与标签图（按图转录、未检测、待复核）和 {demoProducts.length} 组合成示例；用户提供材料不是平台实拍。
            </li>
          </ul>
          <div className="btn-row">
            <Link className="btn btn--soft btn--sm" to="/contribute">
              去纠错 / 补充标签
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/merchant/feedback">
              商家反馈页
            </Link>
          </div>
        </Card>
      </Section>

      <Card className="stack stack--sm">
        <Disclaimer kind="user" />
        <Disclaimer kind="merchant" />
        <Disclaimer kind="public" />
        <p className="tiny">
          食安有据 · Food-Verified · 演示版。{hasDraftRules ? '规则库仍有待核验规则，结论仅供参考。' : `规则库已按标准原文逐条核对（${claimsUpdatedAt}），结论仅供参考。`}
        </p>
      </Card>
    </div>
  )
}
