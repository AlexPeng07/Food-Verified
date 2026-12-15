import { Link } from 'react-router-dom'
import { MascotNote } from '../../components/Mascot'
import { AllergenCard, IngredientFlow } from '../../components/domain'
import { FixCard, LevelCounts, ProductPicker } from '../../components/merchant'
import { Card, Disclaimer, Notice, Section } from '../../components/ui'
import { allergenClasses } from '../../lib/seed'
import { upsertProduct } from '../../lib/models'
import { useMerchantProduct } from '../../lib/useMerchantProduct'

/**
 * 配料与致敏 `/merchant/check/ingredients`
 */
export default function CheckIngredientsPage() {
  const { id, setId, product, check, refresh } = useMerchantProduct()

  if (!product || !check) {
    return <ProductPicker value={id} onChange={setId} />
  }

  const ingFixes = check.fixes.filter((f) => f.area === 'ingredients')

  const toggle = (classId: string) => {
    const declared = product.allergenDeclared.includes(classId)
    upsertProduct({
      ...product,
      allergenDeclared: declared ? product.allergenDeclared.filter((x) => x !== classId) : [...product.allergenDeclared, classId],
    })
    refresh()
  }

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <span className="tag tag--ochre">三项自查 · 三</span>
        <h1>配料与致敏</h1>
        <p className="lead">点任意成分，看它是什么、在这件商品里起什么作用；致敏物质只在配料表文本内匹配，不从品名推断。</p>
      </header>

      <ProductPicker value={id} onChange={setId} />
      <LevelCounts fixes={ingFixes} label="配料与致敏风险计数" />

      <Card className="card--sunken">
        <MascotNote
          pose={check.evaluation.allergens.length ? 'alert' : 'magnifier'}
          text={
            check.evaluation.allergens.length
              ? `配料里匹配到 ${check.evaluation.allergens.length} 类致敏物质，看看声明里有没有覆盖到。`
              : '配料表里没有匹配到八类致敏物质。没匹配到不等于不含，包装上的标示为准。'
          }
          size={84}
        />
      </Card>

      <Section title="配料表与成分作用" sub={`${check.evaluation.ingredients.length} 项 · 点任意成分看它在商品里的作用`}>
        <Card>
          <IngredientFlow nodes={check.evaluation.ingredients} product={check.evaluation.product} />
        </Card>
      </Section>

      <Section title="致敏物质声明" sub="勾选后即写入档案，并生成新版本">
        <Card className="stack">
          <div className="grid grid--3">
            {allergenClasses.map((c) => {
              const hit = check.evaluation.allergens.find((a) => a.classId === c.id)
              return (
                <label key={c.id} className="check">
                  <input type="checkbox" checked={product.allergenDeclared.includes(c.id)} onChange={() => toggle(c.id)} />
                  <span>
                    {c.name}
                    {hit ? (
                      <span className={`tag ${hit.confidence === 'high' ? 'tag--ochre' : 'tag--stone'}`} style={{ marginLeft: 6 }}>
                        配料中出现
                      </span>
                    ) : null}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="tiny">致敏物质标示在现行标准里是推荐性条款，但把提示做清楚能减少纠纷。</p>
        </Card>
      </Section>

      <Section title="配料中匹配到的致敏物质">
        <AllergenCard hits={check.evaluation.allergens} />
      </Section>

      <Section title="怎么改" sub="问题—依据—建议">
        {ingFixes.length ? (
          <div className="stack">
            {ingFixes.map((f) => (
              <FixCard key={f.id} item={f} />
            ))}
          </div>
        ) : (
          <Notice tone="moss">配料与致敏没有待改项。</Notice>
        )}
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to={`/merchant/products/new?id=${product.id}`}>
          去档案里改配料
        </Link>
        <Link className="btn btn--ghost" to="/merchant/check/nutrition">
          看营养结构
        </Link>
        <Link className="btn btn--ghost" to="/merchant/fixes">
          看全部修正清单
        </Link>
      </div>

      <Disclaimer kind="merchant" />
    </div>
  )
}
