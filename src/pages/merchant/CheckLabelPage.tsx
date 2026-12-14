import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { FixCard, LevelCounts, ProductPicker } from '../../components/merchant'
import { Card, Disclaimer, Notice, Section } from '../../components/ui'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

interface FormatTip {
  key: string
  title: string
  text: string
  clause: string
  status: 'current' | 'notYet'
  effective?: string
  apply: string
}

/** 格式提示（字高、日期格式）—— 摘录自本地存档的标准原文，只提示不自判 */
const FORMAT_TIPS: FormatTip[] = [
  {
    key: 'height',
    title: '字高：强制标示内容不小于 1.8 mm',
    text: '预包装食品包装物或包装容器最大表面面积大于 35 cm² 时（最大表面面积计算方法见附录 A），强制标示内容的文字、符号、数字的高度不得小于 1.8 mm。',
    clause: 'GB 7718—2011 3.9',
    status: 'current',
    apply: '适用于最大表面面积大于 35 cm² 的预包装食品；需在实物上用尺核对。',
  },
  {
    key: 'date',
    title: '日期：清晰标示，不得加贴、补印或篡改',
    text: '应清晰标示预包装食品的生产日期和保质期。如日期标示采用“见包装物某部位”的形式，应标示所在包装物的具体部位。日期标示不得另外加贴、补印或篡改。',
    clause: 'GB 7718—2011 4.1.7.1',
    status: 'current',
    apply: '适用于预包装食品；日期应直接印在包装上，不能另贴标签。',
  },
  {
    key: 'order',
    title: '日期顺序：按年、月、日',
    text: '应按年、月、日的顺序标示日期，如果不按此顺序标示，应注明日期标示顺序。',
    clause: 'GB 7718—2011 4.1.7.3',
    status: 'current',
    apply: '适用于预包装食品；不按年、月、日顺序时必须在标签上注明顺序。',
  },
  {
    key: 'date2025',
    title: '新标：生产日期 + 保质期到期日',
    text: '应按照年、月、日的顺序清晰标示预包装食品的生产日期和保质期到期日。保质期 6 个月及以上的，可仅标示保质期和保质期到期日。日期标示应清晰醒目、易于辨认，不应与包装物、容器分离，不得加贴、补印、修改。',
    clause: 'GB 7718—2025 4.7.1',
    status: 'notYet',
    effective: '2027-03-16',
    apply: '2027-03-16 起实施，仅作改版预览，不用于判定今天的产品。',
  },
]

/**
 * 标签完整性 `/merchant/check/label`
 */
export default function CheckLabelPage() {
  const { id, setId, product, check } = useMerchantProduct()

  if (!product || !check) {
    return <ProductPicker value={id} onChange={setId} />
  }

  const labelFixes = check.fixes.filter((f) => f.area === 'label')
  const present = check.labelFields.filter((f) => f.present).length

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">三项自查 · 二</span>
        <h1>标签完整性</h1>
        <p className="lead">
          当前业态：{check.businessType.name}。{check.businessType.suggest}
        </p>
      </header>

      <ProductPicker value={id} onChange={setId} />

      <Card className="card--sunken">
        <MascotNote
          pose={labelFixes.length ? 'card' : 'thumb'}
          text={
            labelFixes.length
              ? `${check.labelFields.length} 项里还有 ${labelFixes.length} 项要补。补完再生成公示码。`
              : `${check.labelFields.length} 项都填了，可以往下走配料与致敏。`
          }
          size={84}
        />
      </Card>

      <div className="row" style={{ gap: 8 }}>
        <span className="tag tag--moss">
          已填 {present}/{check.labelFields.length}
        </span>
        <span className="tag tag--plain">适用：{check.applicable.join('、')}</span>
        {check.notApplicable.length ? <span className="tag tag--stone">不适用：{check.notApplicable.join('、')}</span> : null}
      </div>
      <LevelCounts fixes={labelFixes} label="标签完整性风险计数" />

      <Section title="逐项核对" sub="带条款位置">
        <div className="list">
          {check.labelFields.map((f) => (
            <div key={f.key} className="list__item" style={{ alignItems: 'flex-start' }}>
              <span style={{ flex: 'none', marginTop: 2, color: f.present ? 'var(--moss)' : f.level === 'tip' ? 'var(--ink-3)' : 'var(--ochre)' }}>
                <Icon name={f.present ? 'check' : f.level === 'tip' ? 'info' : 'alert'} size={20} />
              </span>
              <span className="list__main">
                <span className="list__title">{f.label}</span>
                <span className="list__sub">
                  {f.value ? `${f.value} · ` : ''}
                  {f.note ? `${f.note} · ` : ''}
                  {f.clause}
                </span>
              </span>
              <span className={`tag ${f.present ? 'tag--moss' : f.level === 'tip' ? 'tag--stone' : 'tag--ochre'}`}>{f.present ? '已填' : f.level === 'tip' ? '自行确认' : '缺'}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="格式提示" sub="字高与日期格式——平台不采集实物照片，按标准逐项自行核对">
        {check.businessType.id === 'prepackaged' ? (
          <div className="stack stack--sm">
            <Notice tone="sand">以下为 GB 7718 的字高与日期格式要求，点开每条可看条款原文与适用说明。</Notice>
            <div className="stack stack--sm">
              {FORMAT_TIPS.map((t) => (
                <details key={t.key} className="fmt-tip">
                  <summary className="fmt-tip__summary">
                    <span className="fmt-tip__title">{t.title}</span>
                    <span className={`tag ${t.status === 'current' ? 'tag--moss' : 'tag--stone'}`}>
                      {t.status === 'current' ? '现行' : `${t.effective} 实施`}
                    </span>
                  </summary>
                  <div className="fmt-tip__body">
                    <p>{t.text}</p>
                    <p className="tiny">{t.clause}</p>
                    <p className="tiny">{t.apply}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        ) : (
          <Notice tone="sand">当前业态：{check.businessType.name}，不套用预包装食品标签的字高与日期格式要求。</Notice>
        )}
      </Section>

      <Section title="怎么改" sub="问题—依据—建议">
        {labelFixes.length ? (
          <div className="stack">
            {labelFixes.map((f) => (
              <FixCard key={f.id} item={f} />
            ))}
          </div>
        ) : (
          <Notice tone="moss">标签完整性没有待改项。</Notice>
        )}
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to={`/merchant/products/new?id=${product.id}`}>
          去档案里补
        </Link>
        <Link className="btn btn--ghost" to="/merchant/check/ingredients">
          下一步：配料与致敏
        </Link>
        <Link className="btn btn--ghost" to="/merchant/fixes">
          看全部修正清单
        </Link>
      </div>

      <Disclaimer kind="merchant" />
    </div>
  )
}
