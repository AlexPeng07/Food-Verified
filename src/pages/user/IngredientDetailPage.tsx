import { useEffect, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../../styles/u1.css'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState } from '../../components/States'
import { ArchiveCard, ClauseCite } from '../../components/domain'
import { Card, Disclaimer, KV, Notice, Section, SourceBadge } from '../../components/ui'
import { buildCitation, detectAllergens, parseIngredients } from '../../lib/engine'
import { recordTermView } from '../../lib/achievements'
import { listHistory } from '../../lib/models'
import { OFFICIAL_CHANNELS, additivesNote, allergenById, allProducts, displayableAdditives, ingredients, manifest } from '../../lib/seed'
import type { Additive, Ingredient, ProductData } from '../../lib/types'

type AdditiveRef = { cns: string; functions: string[] }

function additiveRefOf(ing: Ingredient): AdditiveRef | null {
  const raw = (ing as unknown as { additive?: AdditiveRef | string | null }).additive
  if (!raw || typeof raw === 'string') return null
  return raw
}

const CATEGORY_USE: Record<string, string> = {
  谷物: '常作为主食或粉类原料，出现在配料表靠前的位置。',
  淀粉: '常用来增稠、成型或作载体，用量通常不大。',
  糖与甜味: '提供甜味。糖醇与高倍甜味剂不属于“糖”，但仍有甜味。',
  食品添加剂: '按 GB 2760 的功能类别使用，具体使用范围与用量以标准为准。',
  乳制品: '乳及乳制品，属于八类致敏物质之一，用作配料时需提示。',
  蛋制品: '蛋类及其制品，属于八类致敏物质之一，用作配料时需提示。',
  大豆制品: '大豆及其制品，属于八类致敏物质之一，用作配料时需提示。',
  调味料: '提供咸鲜味，钠含量常来自这一类。',
  油脂: '提供脂肪与能量；含氢化或部分氢化油脂时涉及反式脂肪标示。',
  坚果: '坚果及其果仁类制品，属于八类致敏物质之一，用作配料时需提示。',
  水产: '鱼类或甲壳类及其制品，属于八类致敏物质之一，用作配料时需提示。',
  其他: '词条未归入常见类别，按配料表原文理解即可。',
}

function cnsList(cns: string): string[] {
  return cns
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function matchAdditives(ing: Ingredient, ref: AdditiveRef | null): Additive[] {
  if (!ref) return []
  const codes = cnsList(ref.cns)
  return displayableAdditives.filter((a) => {
    if (cnsList(a.cns).some((c) => codes.includes(c))) return true
    const main = a.name.replace(/[（(].*$/, '')
    return main === ing.name || ing.aliases.some((al) => main === al)
  })
}

function productHas(product: ProductData, ing: Ingredient): boolean {
  const terms = [ing.name, ...ing.aliases]
  return parseIngredients(product.ingredientsText).some((n) => terms.some((t) => n.raw.includes(t) || n.name === t))
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/**
 * 成分详情 `/ingredients/:slug`（09 §2.10）
 * 是什么 → 常见用途 → GB 2760 中的位置 → 是否致敏 → 出现在哪些档案中 → 来源与核验日期
 */
export default function IngredientDetailPage() {
  const { slug } = useParams()
  const ing = useMemo(() => {
    if (!slug) return undefined
    const byId = ingredients.find((i) => i.id === slug)
    if (byId) return byId
    const name = safeDecode(slug)
    return ingredients.find((i) => i.name === name || i.aliases.includes(name))
  }, [slug])

  const history = useMemo(() => listHistory(), [])

  useEffect(() => {
    if (ing) recordTermView(ing.name)
  }, [ing])

  if (!ing) {
    const key = slug ? safeDecode(slug) : ''
    const chars = Array.from(new Set(key.split('')))
    const near = ingredients
      .map((i) => ({ i, score: chars.filter((c) => i.name.includes(c)).length }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => x.i)
    return (
      <div className="stack stack--lg">
        <Card>
          <EmptyState
            art="card"
            title="这个词条还没有收录"
            text={`词典里没有「${key}」这一条。可以提交补充，或者把配料表贴到标签翻译里逐词看。`}
            actions={
              <>
                <Link className="btn btn--primary btn--sm" to={`/translate?text=${encodeURIComponent(key)}`}>
                  去标签翻译
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/contribute">
                  提交补充
                </Link>
                <Link className="btn btn--ghost btn--sm" to="/ingredients">
                  回成分词典
                </Link>
              </>
            }
          />
          {near.length ? (
            <div className="stack stack--sm u1-gap-top">
              <p className="tiny">相近词条：</p>
              <div className="u1-chiprow">
                {near.map((n) => (
                  <Link key={n.id} to={`/ingredients/${n.id}`} className="tag tag--plain">
                    {n.name}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  const ref = additiveRefOf(ing)
  const matched = matchAdditives(ing, ref)
  const hits = detectAllergens(ing.name)
  const inDemo = allProducts.filter((p) => productHas(p, ing))
  const inHistory = history.filter((h) => productHas(h.product, ing))
  const related = ingredients.filter((i) => i.id !== ing.id && (i.category === ing.category || i.allergens.some((a) => ing.allergens.includes(a)))).slice(0, 6)
  const seedFile = manifest.files.find((f) => f.file === 'ingredients.json')
  const allergenCite = buildCitation('GB 7718—2025', '4.12.1')

  return (
    <div className="stack stack--lg">
      <header className="stack stack--sm">
        <div className="row" style={{ gap: 8 }}>
          <Link className="tag tag--moss" to="/ingredients">
            成分词典
          </Link>
          <span className="tag tag--plain">{ing.category}</span>
          <span className="tag tag--stone num">{ing.id}</span>
        </div>
        <h1>{ing.name}</h1>
        {ing.aliases.length ? <p className="tiny">别名：{ing.aliases.join('、')}</p> : null}
        <p className="lead">{ing.summary}</p>
      </header>

      <Card className="card--sunken">
        <MascotNote pose="think" text="这一页只解释词义：它是什么、属于哪一类、要不要提示致敏。" />
      </Card>

      <Section title="是什么" sub="词条字段都来自种子数据">
        <Card className="stack stack--sm">
          <KV
            items={[
              { k: '名称', v: ing.name },
              { k: '别名', v: ing.aliases.length ? ing.aliases.join('、') : '未标示' },
              { k: '类别', v: ing.category },
              { k: '词条状态', v: ing.status },
              { k: '致敏类别', v: ing.allergens.length ? ing.allergens.map((a) => allergenById.get(a)?.name ?? a).join('、') : '未标示' },
            ]}
          />
          <p className="tiny">“词条状态”来自种子数据的 status 字段，用于标注词条整理进度。</p>
        </Card>
      </Section>

      <Section title="常见用途" sub="按品类给的通用说明，不是标签标示信息">
        <Card className="stack stack--sm">
          <p>{CATEGORY_USE[ing.category] ?? CATEGORY_USE['其他']}</p>
          {ref ? <p className="muted">在 GB 2760 里的功能类别：{ref.functions.join('、')}。</p> : null}
          <p className="tiny">同一类配料的用途差别很大，具体以产品配料表与执行标准为准。</p>
        </Card>
      </Section>

      <Section title="在 GB 2760 中的位置" sub="GB 2760—2024 附录 A 表 A.1">
        {ref ? (
          <div className="stack stack--sm">
            <Card className="stack stack--sm">
              <div className="row row--between">
                <strong className="cite__code">CNS {ref.cns}</strong>
                <span className="tag tag--moss">GB 2760—2024 附录 A</span>
              </div>
              <p className="muted">功能类别：{ref.functions.join('、')}</p>
              {matched.length ? (
                <div className="stack stack--sm">
                  {matched.map((a) => (
                    <div key={a.id} className="card card--flat stack stack--sm" style={{ padding: 12 }}>
                      <strong>{a.name}</strong>
                      <p className="tiny">
                        CNS {a.cns} · INS {a.ins} · GB 2760 页码 {a.page}
                        {a.nameEn ? ` · ${a.nameEn}` : ''}
                      </p>
                      <p className="tiny">功能类别：{a.functions.join('、')}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="tiny">词库中暂未收录与它对应的添加剂词条，可结合 GB 2760 原文核对。</p>
              )}
              <p className="tiny">{additivesNote}</p>
              <div>
                <Link className="btn btn--soft btn--sm" to={`/additives?q=${encodeURIComponent(ing.name)}`}>
                  在添加剂查询里看
                  <Icon name="arrow-right" size={16} />
                </Link>
              </div>
            </Card>
          </div>
        ) : (
          <Card className="stack stack--sm">
            <p>本词典没有收录它的 GB 2760 条目。</p>
            <p className="muted">词库里暂未收录这个配料的可引用条目，可以结合 GB 2760 原文进一步核对。</p>
            <p className="tiny">
              想查原文，可以去
              <a href={OFFICIAL_CHANNELS['食品安全国家标准数据检索平台']} target="_blank" rel="noreferrer noopener">
                食品安全国家标准数据检索平台
              </a>
              检索 GB 2760—2024。
            </p>
          </Card>
        )}
      </Section>

      <Section title="是否致敏" sub="只在配料表文本内匹配，不从商品名推断">
        <div className="stack stack--sm">
          {ing.allergens.length ? (
            <div className="grid grid--2">
              {ing.allergens.map((id) => {
                const cls = allergenById.get(id)
                return (
                  <Card key={id} className="card--flat stack stack--sm">
                    <div className="row row--between">
                      <strong>{cls?.name ?? id}</strong>
                      <span className="tag tag--ochre">八类致敏物质</span>
                    </div>
                    {cls ? <p className="tiny">GB 7718—2025 4.12.1 第 {cls.clause} 项 · 常见写法：{cls.examples.join('、')}</p> : null}
                  </Card>
                )
              })}
            </div>
          ) : (
            <Card className="card--flat stack stack--sm">
              <p>词条未标注致敏类别。</p>
              <p className="tiny">未标注不等于不含，仍以包装上的致敏提示为准。</p>
            </Card>
          )}
          {ing.allergenNote ? <Notice tone="ochre">{ing.allergenNote}</Notice> : null}
          {hits.length ? (
            <Card className="card--flat stack stack--sm">
              <p className="tiny">用词条名在致敏词典里匹配到的原文：</p>
              <ul className="stack stack--sm" style={{ margin: 0, paddingLeft: 18 }}>
                {hits.map((h) => (
                  <li key={`${h.classId}-${h.term}`} className="tiny">
                    “{h.term}”属于{h.className}
                    {h.confidence === 'check' ? `（${h.note ?? '需核对来源'}）` : ''}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <ClauseCite cite={allergenCite} />
          <p className="tiny">该条款 2027-03-16 起实施，今天只作改版预览。</p>
        </div>
      </Section>

      <Section title="出现在哪些档案中" sub={`档案 ${inDemo.length} 件 · 我的核验记录 ${inHistory.length} 条`}>
        {inDemo.length || inHistory.length ? (
          <div className="stack stack--sm">
            {inDemo.map((p) => (
              <ArchiveCard
                key={p.id}
                product={p}
                no={p.no ?? `A-${1023 + allProducts.indexOf(p)}`}
                to={`/products/${p.id}`}
                claimCount={p.claims.length}
                summary="配料表含该词条"
              />
            ))}
            {inHistory.map((h) => (
              <ArchiveCard key={h.id} product={h.product} to={`/result/${h.id}`} claimCount={h.claimCount} summary="我的核验记录" />
            ))}
            <p className="tiny">社区上传档案按图转录；示例档案为合成数据；个人记录保存在你的个人空间。</p>
          </div>
        ) : (
          <Card className="card--flat stack stack--sm">
            <p>示例档案和我的核验记录里都还没有出现这个配料。</p>
            <p className="tiny">拍一件包装走一遍核验，记录里出现它时这里会自动列出。</p>
            <div>
              <Link className="btn btn--soft btn--sm" to="/scan">
                拍照核验
              </Link>
            </div>
          </Card>
        )}
      </Section>

      {related.length ? (
        <Section title="相关词条" sub="同类别或同致敏类别">
          <div className="u1-chiprow">
            {related.map((r) => (
              <Link key={r.id} to={`/ingredients/${r.id}`} className="tag tag--plain">
                {r.name}
              </Link>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="来源与核验日期">
        <Card className="card--flat stack stack--sm">
          <KV
            items={[
              { k: '数据文件', v: seedFile?.file ?? 'ingredients.json' },
              { k: '来源', v: seedFile?.source ?? '未标注' },
              { k: '状态', v: seedFile?.status ?? '未标注' },
              { k: '更新日期', v: manifest.updatedAt },
            ]}
          />
          <p className="tiny">
            词条为常识性描述与标准条文的整理，不是检测结果 <SourceBadge kind="ref" />
          </p>
          <Disclaimer kind="user" />
        </Card>
      </Section>

      <div className="btn-row">
        <Link className="btn btn--soft" to="/ingredients">
          <Icon name="arrow-left" size={18} />
          回成分词典
        </Link>
        <Link className="btn btn--soft" to={`/translate?text=${encodeURIComponent(ing.name)}`}>
          去标签翻译
        </Link>
        <Link className="btn btn--ghost" to="/additives">
          添加剂查询
        </Link>
        <Link className="btn btn--ghost" to="/claims">
          声称词典
        </Link>
      </div>
    </div>
  )
}
