import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/favorites.css'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Notice, PageHead, Section, SourceBadge, type SourceKind } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { getBusiness, getHistory, getProduct, listFavorites, productToData, toggleFavorite } from '../../lib/models'
import { allProductById } from '../../lib/seed'
import { storageAvailable } from '../../lib/store'
import type { ProductData } from '../../lib/types'

/**
 * 我的收藏 `/favorites`
 * 把在结果页 / 商品详情页点过「收藏」的商品集中在这里，支持直接看结论与取消收藏；
 * 收藏保存在你的个人空间，可随备份一起导出。
 */

const SOURCE_KIND: Record<ProductData['source'], SourceKind> = {
  demo: 'demo',
  provided: 'provided',
  photo: 'photo',
  merchant: 'merchant',
  off: 'off',
  crowd: 'crowd',
  scan: 'merchant',
}

function resolveProduct(id: string): { product?: ProductData; to?: string } {
  const h = getHistory(id)
  if (h) return { product: h.product, to: `/result/${id}` }
  const d = allProductById.get(id)
  if (d) return { product: d, to: `/result/${id}` }
  const mp = getProduct(id)
  if (mp) return { product: productToData(mp, getBusiness()), to: `/result/${id}` }
  return {}
}

export default function FavoritesPage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [tick, setTick] = useState(0)

  const favorites = useMemo(() => (storageOk ? listFavorites() : []), [storageOk, tick])
  const rows = useMemo(
    () => favorites.map((id) => ({ id, ...resolveProduct(id) })),
    [favorites],
  )
  const validCount = rows.filter((r) => r.product).length

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="我的收藏" title="我的收藏" lead="把想再看的商品集中在这里，保存在你的个人空间。" />
        <Card>
          <ErrorState
            title="暂时读不到数据存储"
            text="浏览器禁用了站点存储，收藏记录只在本次会话有效。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="我的收藏"
        title="我的收藏"
        lead="在结果页或商品档案里点过「收藏」的商品都集中在这里，随时回看结论或重新对比。"
        right={
          <Link className="btn btn--soft btn--sm" to="/products">
            看商品档案
          </Link>
        }
      />

      <Notice tone="sand">{COPY.localOnly} 收藏可随备份一起导出。</Notice>

      <Card className="card--sunken">
        <MascotNote pose="star" text="想再回看的商品都收在这里；点「看结论」回到四态结果，点「取消收藏」就移出。" />
      </Card>

      <Section
        title="收藏的商品"
        sub={rows.length ? `共 ${rows.length} 件${validCount < rows.length ? `，其中 ${validCount} 件可查看结论` : ''}` : '还没有收藏'}
        more="去核验历史"
        moreTo="/history"
      >
        {rows.length ? (
          <div className="stack stack--sm">
            {rows.map((row) => {
              const p = row.product
              const thumb = p?.source === 'provided' && p.images?.front ? `/archive/${p.images.front}` : null
              const canOpenArchive = Boolean(p && p.source === 'provided' && allProductById.has(row.id))
              return (
                <Card key={row.id} className="fav-row">
                  <div className="fav-row__main">
                    <span className="fav-row__thumb" aria-hidden="true">
                      {thumb ? <img src={thumb} alt="" loading="lazy" /> : <Icon name="star" size={22} />}
                    </span>
                    <div className="fav-row__body">
                      <strong className="fav-row__title">
                        {p?.name ?? '商品记录已不存在'}
                        {p ? <SourceBadge kind={SOURCE_KIND[p.source]} /> : null}
                      </strong>
                      {p ? (
                        <p className="tiny">
                          {[p.spec, p.category].filter(Boolean).join(' · ')}
                          {p.spec || p.category ? ' · ' : ''}
                          {p.claims.length} 条声称
                        </p>
                      ) : (
                        <p className="tiny">这件商品的核验记录已不存在，可以取消收藏后重新核验。</p>
                      )}
                    </div>
                  </div>
                  <div className="btn-row">
                    {row.to ? (
                      <Link className="btn btn--soft btn--sm" to={row.to}>
                        看结论
                      </Link>
                    ) : null}
                    {canOpenArchive ? (
                      <Link className="btn btn--ghost btn--sm" to={`/products/${row.id}`}>
                        看商品档案
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        toggleFavorite(row.id)
                        setTick((t) => t + 1)
                        toast(`已取消收藏：${row.product?.name ?? row.id}`)
                      }}
                    >
                      <Icon name="star" size={16} />
                      取消收藏
                    </button>
                  </div>
                </Card>
              )
            })}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="shelf"
              title="还没有收藏"
              text="在结果页或商品档案里点「收藏」，想再看的商品会出现在这里。"
              actions={
                <>
                  <Link className="btn btn--primary btn--sm" to="/scan">
                    拍照核验
                  </Link>
                  <Link className="btn btn--ghost btn--sm" to="/products">
                    看商品档案
                  </Link>
                </>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="接下来">
        <div className="btn-row">
          <Link className="btn btn--primary" to="/products">
            去商品档案
            <Icon name="arrow-right" size={18} />
          </Link>
          <Link className="btn btn--soft" to="/compare">
            同类对比
          </Link>
          <Link className="btn btn--ghost" to="/history">
            核验历史
          </Link>
        </div>
      </Section>
    </div>
  )
}
