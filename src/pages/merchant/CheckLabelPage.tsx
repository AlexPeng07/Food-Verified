import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { FixCard, LevelCounts, ProductPicker } from '../../components/merchant'
import { Card, Disclaimer, Notice, Section } from '../../components/ui'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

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
