import { Link } from 'react-router-dom'
import { OUTCOME_LABEL, StateBadge, type Outcome } from '../components/Icons'
import { Mascot, type MascotPose } from '../components/Mascot'
import { Card, Section } from '../components/ui'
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
import { DATA_COUNTS } from '../lib/dataStats'

const FOUR_STATES: { outcome: Outcome; pose: MascotPose; text: string }[] = [
  { outcome: 'meets', pose: 'wave', text: '标签标示值满足该声称在标准里的条件。' },
  { outcome: 'not_meets', pose: 'alert', text: '标签标示值或配料与该声称冲突，逐条列出冲突点。' },
  { outcome: 'insufficient_evidence', pose: 'question', text: '缺少关键数据时，会列出缺哪些项；未标示项如实显示“未标示”。' },
  { outcome: 'needs_check', pose: 'think', text: '数值满足，同时列出需要继续核对的附加条件。' },
]

const PLATFORM_NOTES = [
  '结论基于公开标准文本与标签标示值对照，给出四态结论与条款依据。',
  '标签未写的项显示“未标示”，按原始标签信息如实呈现。',
  '身体与饮食数据用于日常参考，特殊人群可以咨询医生或营养师。',
  '参考值统一标注“参考值”，与标签标示值分开展示。',
  '标准条款、来源链接与生效日期来自公开标准原文。',
  '支持拍照自动识别、手动修改与 AI 检索增强答疑、个性化分析。',
]

const AI_CAPS = [
  {
    title: '拍照识别',
    text: '上传包装照片后自动转录名称、配料、营养成分表与声称；字段需要修改时展开手动修改即可。',
  },
  {
    title: '检索增强答疑',
    text: '先检索平台知识库，再由 DeepSeek 依据来源作答并校验 [S#] 引用，支持带图提问。',
  },
  {
    title: 'AI 个性化分析',
    text: '把身体参考与饮食日记汇总成数字，由小据实时生成解读、缺口建议与追问回答。',
  },
  {
    title: '悬浮实时提示',
    text: '右下角常驻小据，按商家端与用户端的当前页面自动生成下一步建议，并支持换一条。',
  },
  {
    title: '流式输出',
    text: '答疑、个性化分析、商品逐条解读与小据对话都采用流式输出，回答内容边生成边显示。',
  },
  {
    title: '全站搜索',
    text: '一次搜索覆盖商品档案、全部食物数据、声称规则、标准条款、词条、商家公示、商品笔记与功能入口。',
  },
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

      <Section title="平台口径" sub="清晰、可核对、可追溯">
        <Card>
          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            {PLATFORM_NOTES.map((t) => (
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
          2025 版两份标准 2027-03-16 实施，页面同时提供现行版与新标版双版本对照，方便提前核对标签改版。
        </p>
      </Section>

      <Section title="数据来源与许可" sub="只写能查到的出处">
        <div className="grid grid--2">
          <Card className="card--flat stack stack--sm">
            <strong>食物参考库</strong>
            <p className="tiny">
              共 {DATA_COUNTS.foodTotal.toLocaleString('zh-CN')} 条食物数据：精选 {DATA_COUNTS.foodReference} 条、全量成分表{' '}
              {DATA_COUNTS.composition.toLocaleString('zh-CN')} 条、GI {DATA_COUNTS.gi} 种、嘌呤 {DATA_COUNTS.purine} 条。
            </p>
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
            <p className="tiny">
              GI {DATA_COUNTS.gi} 种食物分 9 个品类；嘌呤 {DATA_COUNTS.purine} 条含品类与常用别名。
            </p>
            <p className="tiny">GI：{giSource}</p>
            <p className="tiny">嘌呤：{purineSource}</p>
          </Card>
          <Card className="card--flat stack stack--sm">
            <strong>生长曲线</strong>
            <p className="tiny">{growthBmiSource}</p>
            <p className="tiny">用于身高体重记录与参考区间对照。</p>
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
            四种表情对应四种结论：点头、举手提醒、歪头问号、托腮看放大镜。我还会读配料、扫标签、举灵感便签和指路；在首页可以点我换动作，在各页可以戳一戳，保存、收藏、发布或遇到问题时，右下角的我会立刻做动作回应你。
          </p>
        </Card>
      </Section>

      <Section title="AI 小据" sub="贯穿识别、答疑、分析与提示，全部关闭思考、低延迟返回">
        <div className="grid grid--2">
          {AI_CAPS.map((c) => (
            <Card key={c.title} className="card--flat stack stack--sm">
              <strong>{c.title}</strong>
              <p className="tiny">{c.text}</p>
            </Card>
          ))}
        </div>
      </Section>

      <Section title="我的数据" sub="昵称即身份，记录随个人空间保存">
        <Card className="stack stack--sm">
          <p className="muted">{COPY.localOnly}</p>
          <p className="muted">草稿、核验历史、清单、日记、商家产品与版本记录都保存在你的个人空间，可以在“我的”里导出备份。</p>
          <div>
            <Link className="btn btn--soft btn--sm" to="/me">
              去导出 / 导入
            </Link>
          </div>
        </Card>
      </Section>

      <Section title="功能说明与反馈" sub="照片自动填、AI 答疑与数据来源">
        <Card className="stack stack--sm">
          <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
            <li>拍照识别：上传包装照片后，进入下一步会自动识别并填入名称、配料、营养成分表与声称，需要修改时展开手动修改即可。答疑由 DeepSeek 依据平台知识库来源作答并校验引用编号；个性化分析只发送身体参考与当天汇总数字，不包含姓名等个人信息。</li>
            <li>
              {hasDraftRules
                ? '规则库持续核对中，核对通过的规则会即时用于判定。'
                : `规则库共 ${claims.length} 条，已按标准原文逐条核对（核对日期 ${claimsUpdatedAt}），每次判定附规则版本与核对日期。`}
            </li>
            <li>昵称即身份：草稿、历史、产品与版本随你的个人空间保存，可随时导出备份。</li>
            <li>
              档案库共 {archiveProducts.length + demoProducts.length} 件：包含 {archiveProducts.length} 组社区用户 我爱吃吃 上传的商品图与标签图（按图转录）和 {demoProducts.length} 组合成示例，通过来源角标清晰区分。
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
        <p className="tiny">
          食安有据 · Food-Verified · 公开标准文本对照参考平台。{hasDraftRules ? '规则库持续核对中。' : `规则库已按标准原文逐条核对（${claimsUpdatedAt}）。`}
        </p>
      </Card>
    </div>
  )
}
