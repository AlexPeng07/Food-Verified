import '../../styles/u3.css'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Field, Notice, PageHead, Section, Segmented, SourceBadge, type SourceKind } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { allergenClasses, badges, allProductById } from '../../lib/seed'
import {
  getBusiness,
  getHistory,
  getProduct,
  getProfile,
  listContributions,
  listDiaryDates,
  listFavorites,
  listGoals,
  listHistory,
  listNotes,
  productToData,
  saveProfile,
  todayStr,
  toggleFavorite,
  type ProfileMember,
} from '../../lib/models'
import {
  downloadJson,
  exportBackup,
  getIdentity,
  idbDel,
  idbKeys,
  importBackup,
  listKVKeys,
  removeKV,
  setNickname,
  storageAvailable,
  uid,
  type BackupFile,
} from '../../lib/store'
import type { ProductData } from '../../lib/types'

/**
 * 我的 `/me`（09 §2.16）
 * 昵称与身份凭证 → 收藏 → 笔记 → 纠错 → 贡献 → 家庭档案（忌口）→ 成就墙 → 导出 / 导入备份 → 清空个人数据。
 * 没有账号：全部内容只保存在这台设备的浏览器里。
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

function fmtAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('zh-CN')
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function maxStreak(dates: string[]): number {
  const set = new Set(dates)
  let best = 0
  for (const raw of dates) {
    const cur = new Date(`${raw}T00:00:00`)
    if (Number.isNaN(cur.getTime())) continue
    let n = 0
    while (set.has(dayKeyOf(cur))) {
      n += 1
      cur.setDate(cur.getDate() - 1)
    }
    if (n > best) best = n
  }
  return best
}

type BadgeState = 'lit' | 'off' | 'unknown'

export default function MePage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [tick, setTick] = useState(0)
  const [identity, setIdentity] = useState(() => getIdentity('user'))
  const [nick, setNick] = useState(() => getIdentity('user').nickname)
  const [nickSaved, setNickSaved] = useState(false)

  const [profile, setProfile] = useState(() => getProfile())
  const [newAllergens, setNewAllergens] = useState<string[]>([])

  const [mode, setMode] = useState<'merge' | 'overwrite'>('merge')
  const [importMsg, setImportMsg] = useState('')
  const [importErr, setImportErr] = useState('')
  const [cleared, setCleared] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const favorites = useMemo(() => (storageOk ? listFavorites() : []), [storageOk, tick])
  const notes = useMemo(() => (storageOk ? listNotes() : []), [storageOk, tick])
  const contributions = useMemo(() => (storageOk ? listContributions() : []), [storageOk, tick])
  const corrections = useMemo(() => contributions.filter((c) => c.kind === 'correction'), [contributions])
  const myContributions = useMemo(() => contributions.filter((c) => c.kind !== 'correction'), [contributions])
  const historyCount = useMemo(() => (storageOk ? listHistory().length : 0), [storageOk, tick])
  const streak = useMemo(() => (storageOk ? maxStreak(listDiaryDates()) : 0), [storageOk, tick])
  const goals = useMemo(() => (storageOk ? listGoals() : []), [storageOk, tick])

  const favRows = favorites.map((id) => ({ id, ...resolveProduct(id) }))
  const members = profile.members

  const saveNick = () => {
    const next = setNickname('user', nick)
    setIdentity(next)
    setNick(next.nickname)
    setNickSaved(true)
    toast('昵称已保存')
  }

  const addMember = () => {
    if (members.length >= 5) return
    const m: ProfileMember = {
      id: uid(),
      label: `成员 ${members.length + 1}`,
      age: null,
      sex: null,
      heightCm: null,
      weightKg: null,
      activity: 'light',
      allergens: newAllergens,
    }
    const next = { ...profile, members: [...members, m] }
    saveProfile(next)
    setProfile(next)
    setNewAllergens([])
    toast(`已添加家庭成员「${m.label}」`)
  }

  const removeMember = (id: string) => {
    const next = { ...profile, members: members.filter((m) => m.id !== id) }
    saveProfile(next)
    setProfile(next)
    toast('已移除家庭成员')
  }

  const toggleMemberAllergen = (memberId: string, classId: string) => {
    const next = {
      ...profile,
      members: members.map((m) =>
        m.id === memberId ? { ...m, allergens: m.allergens.includes(classId) ? m.allergens.filter((a) => a !== classId) : [...m.allergens, classId] } : m,
      ),
    }
    saveProfile(next)
    setProfile(next)
    toast('已更新家庭忌口设置')
  }

  const onImport = async (file: File) => {
    setImportMsg('')
    setImportErr('')
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as BackupFile
      const res = importBackup(parsed, mode)
      setImportMsg(`已导入 ${res.imported} 项记录。`)
      setTick((t) => t + 1)
      toast(`已导入 ${res.imported} 项记录`)
    } catch (e) {
      setImportErr(e instanceof Error ? e.message : String(e))
    }
  }

  const clearAll = async () => {
    for (const k of listKVKeys()) removeKV(k)
    const keys = await idbKeys('images')
    for (const k of keys) await idbDel('images', k)
    setConfirmClear(false)
    setCleared(true)
    setImportMsg('')
    setImportErr('')
    setIdentity(getIdentity('user'))
    toast('已清空个人数据')
    setNick(getIdentity('user').nickname)
    setProfile(getProfile())
    setTick((t) => t + 1)
  }

  const badgeState = (id: string): BadgeState => {
    switch (id) {
      case 'b-first-scan':
        return historyCount > 0 ? 'lit' : 'off'
      case 'b-3days':
        return streak >= 3 ? 'lit' : 'off'
      case 'b-7days':
        return streak >= 7 ? 'lit' : 'off'
      case 'b-goal':
        return goals.some((g) => g.days.length >= 7) ? 'lit' : 'off'
      default:
        return 'unknown'
    }
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="我的" title="你的个人主页" lead="昵称、收藏、笔记、纠错与贡献都保存在你的个人空间。" />
        <Card>
          <ErrorState
            title="数据存储不可用"
            text="浏览器禁用了站点存储，这些内容读不出来也写不进去。可以换浏览器再导出备份。"
            onRetry={() => setStorageOk(storageAvailable())}
            retryLabel="重新检查"
            detail="localStorage 读写失败（storageAvailable 返回 false）。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg page-report">
      <PageHead eyebrow="我的" title="你的个人主页" lead="昵称、收藏、笔记、纠错与贡献都保存在你的个人空间。" />

      <Notice tone="sand">{COPY.localOnly}</Notice>

      {cleared ? <Notice tone="moss">已清空个人数据。身份凭证与昵称已重置，历史、收藏、笔记、纠错、贡献都已删除。</Notice> : null}

      <Section title="昵称与身份凭证" sub="昵称与凭证用于区分你的个人记录">
        <Card className="stack">
          <MascotNote pose="wave" size={84} text="换个昵称好认一点，不换也没关系。" />
          <Field label="昵称" htmlFor="me-nick" hint="留空会保留原来的昵称">
            <input id="me-nick" className="input" value={nick} maxLength={16} onChange={(e) => { setNick(e.target.value); setNickSaved(false) }} />
          </Field>
          <div className="btn-row">
            <button type="button" className="btn btn--soft btn--sm" onClick={saveNick}>
              保存昵称
            </button>
            {nickSaved ? <span className="tiny">已保存。</span> : null}
          </div>
          <dl className="kv">
            <dt>身份凭证</dt>
            <dd className="u3-mono">{identity.visitorId.slice(0, 8)}</dd>
            <dt>创建于</dt>
            <dd className="num">{fmtAt(identity.createdAt)}</dd>
          </dl>
          <p className="tiny">凭证是你的专属随机编号，与昵称一起标识个人记录，不对应真实身份信息。</p>
        </Card>
      </Section>

      <Section title="个人记录" sub="只统计你的数据">
        <div className="u3-stats">
          <div className="u3-stat">
            <Icon name="history" size={22} />
            <div>
              <div className="u3-stat__num">{historyCount}</div>
              <div className="u3-stat__label">核验历史</div>
            </div>
          </div>
          <div className="u3-stat">
            <Icon name="star" size={22} />
            <div>
              <div className="u3-stat__num">{favorites.length}</div>
              <div className="u3-stat__label">收藏</div>
            </div>
          </div>
          <div className="u3-stat">
            <Icon name="edit" size={22} />
            <div>
              <div className="u3-stat__num">{notes.length}</div>
              <div className="u3-stat__label">笔记</div>
            </div>
          </div>
          <div className="u3-stat">
            <Icon name="upload" size={22} />
            <div>
              <div className="u3-stat__num">{myContributions.length}</div>
              <div className="u3-stat__label">贡献草稿</div>
            </div>
          </div>
        </div>
      </Section>

      <Section title="收藏" sub={`${favorites.length} 件`} more="看核验历史" moreTo="/history">
        {favRows.length ? (
          <div className="stack stack--sm">
            {favRows.map((row) => (
              <Card key={row.id} className="stack stack--sm">
                <div className="u3-row">
                  <div className="u3-row__main">
                    <strong className="u3-wrap-text">{row.product?.name ?? '这件商品的记录已不存在'}</strong>
                    <p className="tiny">
                      {row.product ? (
                        <>
                          {row.product.spec ? `${row.product.spec} · ` : ''}
                          {row.product.claims.length} 条声称 · <SourceBadge kind={SOURCE_KIND[row.product.source]} />
                        </>
                      ) : (
                        '只记得收藏编号，找不到对应的核验记录。'
                      )}
                    </p>
                  </div>
                  <div className="btn-row">
                    {row.to ? (
                      <Link className="btn btn--soft btn--sm" to={row.to}>
                        看结论
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        toggleFavorite(row.id)
                        setTick((t) => t + 1)
                        toast('已取消收藏')
                      }}
                    >
                      取消收藏
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="shelf"
              title="还没有收藏"
              text="在结果页点“收藏”，那件商品就会出现在这里。"
              actions={
                <Link className="btn btn--primary btn--sm" to="/scan">
                  去核验一件
                </Link>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="我的笔记" sub={`${notes.length} 条`} more="去写一条" moreTo="/community">
        {notes.length ? (
          <div className="stack stack--sm">
            {notes.map((n) => (
              <Card key={n.id} className="stack stack--sm">
                <div className="row row--between">
                  <strong className="u3-wrap-text">{n.productName}</strong>
                  <span className="tiny num">{fmtAt(n.at)}</span>
                </div>
                {n.text ? <p style={{ margin: 0 }}>{n.text}</p> : null}
                {n.tags.length ? (
                  <div className="chiprow">
                    {n.tags.map((t) => (
                      <span className="tag tag--plain" key={t}>
                        {t}
                      </span>
                    ))}
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="board"
              title="还没有笔记"
              text="把吃过的感受写在商品下面，第一条随时可以开始。"
              actions={
                <Link className="btn btn--soft btn--sm" to="/community">
                  写下第一条
                </Link>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="我的纠错" sub={`${corrections.length} 份草稿`} more="去贡献页" moreTo="/contribute">
        {corrections.length ? (
          <div className="stack stack--sm">
            {corrections.map((c) => (
              <Card key={c.id} className="stack stack--sm">
                <div className="row row--between">
                  <strong className="u3-wrap-text">{c.product.name}</strong>
                  <span className="tag tag--stone">{c.status}</span>
                </div>
                <p className="tiny">
                  {c.product.claims.length} 条声称 · {fmtAt(c.at)}
                </p>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="frame"
              title="还没有纠错草稿"
              text="在核验结果页点「纠错 / 补充」，核对后的标签信息会存成一份草稿，可导出交给复核台。"
              actions={
                <Link className="btn btn--soft btn--sm" to="/products">
                  去档案库找一件
                </Link>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="我的贡献" sub={`${myContributions.length} 份草稿`} more="去贡献" moreTo="/contribute">
        {myContributions.length ? (
          <div className="stack stack--sm">
            {myContributions.map((c) => (
              <Card key={c.id} className="stack stack--sm">
                <div className="row row--between">
                  <strong className="u3-wrap-text">{c.product.name}</strong>
                  <span className="tag tag--stone">{c.status}</span>
                </div>
                <p className="tiny">
                  {c.product.claims.length} 条声称 · {fmtAt(c.at)}
                </p>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              art="box"
              title="还没有贡献草稿"
              text="把一件包装的标签信息填成结构化字段，生成的结构化 JSON 可以导出交给复核台。"
              actions={
                <Link className="btn btn--soft btn--sm" to="/contribute">
                  生成贡献包
                </Link>
              }
            />
          </Card>
        )}
      </Section>

      <Section title="家庭档案（忌口）" sub="最多 5 人；保存在你的个人空间">
        <div className="stack stack--sm">
          {members.map((m) => (
            <Card key={m.id} className="stack stack--sm">
              <div className="row row--between">
                <strong>{m.label}</strong>
                <button type="button" className="link-btn" onClick={() => removeMember(m.id)}>
                  移除
                </button>
              </div>
              <div className="chiprow">
                {allergenClasses.map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    className="filter"
                    aria-pressed={m.allergens.includes(cls.id)}
                    onClick={() => toggleMemberAllergen(m.id, cls.id)}
                  >
                    {cls.name}
                  </button>
                ))}
              </div>
              <p className="tiny">{m.allergens.length ? `已标 ${m.allergens.length} 类忌口` : '还没有标忌口'}</p>
            </Card>
          ))}

          {members.length < 5 ? (
            <Card className="stack stack--sm">
              <span className="tiny">新增一位成员，先选要避开的类别</span>
              <div className="chiprow">
                {allergenClasses.map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    className="filter"
                    aria-pressed={newAllergens.includes(cls.id)}
                    onClick={() => setNewAllergens((prev) => (prev.includes(cls.id) ? prev.filter((x) => x !== cls.id) : [...prev, cls.id]))}
                  >
                    {cls.name}
                  </button>
                ))}
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn--soft btn--sm" onClick={addMember}>
                  <Icon name="plus" size={16} />
                  添加成员
                </button>
              </div>
            </Card>
          ) : (
            <p className="tiny">已经满 5 位，先移除一位再添加。</p>
          )}
          <p className="tiny">类别取自八类致敏物质（GB 7718—2025 4.12.1），用于配料表与结果页的忌口提醒。</p>
        </div>
      </Section>

      <Section title="成就墙" sub="徽章只记入个人记录，不做排行榜，也不含任何评价">
        <div className="u3-badge-wall">
          {badges.map((b) => {
            const state = badgeState(b.id)
            return (
              <div className={`badge${state === 'lit' ? ' badge--on' : ''}`} key={b.id}>
                <strong>{b.name}</strong>
                <span className="tiny">{b.rule}</span>
                <span className={`tag ${state === 'lit' ? 'tag--moss' : state === 'off' ? 'tag--stone' : 'tag--plain'}`}>
                  {state === 'lit' ? '已点亮' : state === 'off' ? '未达成' : '暂未记录'}
                </span>
              </div>
            )
          })}
        </div>
        <p className="tiny" style={{ marginTop: 8 }}>
          只有能由你的记录判断的徽章才会点亮；需要看词条、分享、商家自查的徽章暂不记录。
        </p>
      </Section>

      <Section title="导出 / 导入备份" sub="更换设备或迁移时使用；备份包含你录入的全部内容">
        <Card className="stack">
          <div className="btn-row">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => downloadJson(`food-verified-backup-${todayStr()}.json`, exportBackup())}>
              <Icon name="download" size={16} />
              导出 JSON 备份
            </button>
          </div>
          <div className="hr" />
          <Field label="导入方式" hint="合并：只补缺失的记录；覆盖：同名的记录以备份为准">
            <Segmented
              value={mode}
              options={[
                { value: 'merge', label: '合并' },
                { value: 'overwrite', label: '覆盖' },
              ]}
              onChange={setMode}
              ariaLabel="导入方式"
            />
          </Field>
          <div className="btn-row">
            <button type="button" className="btn btn--soft btn--sm" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" size={16} />
              选择备份文件
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              aria-label="选择备份文件"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void onImport(file)
                e.target.value = ''
              }}
            />
          </div>
          {importMsg ? <Notice tone="moss">{importMsg}</Notice> : null}
          {importErr ? (
            <ErrorState
              title="备份文件读不了"
              text="这份文件不是本应用导出的备份，或内容已损坏。可以换一份文件再试。"
              detail={importErr}
              onRetry={() => fileRef.current?.click()}
              retryLabel="换一份文件"
            />
          ) : null}
        </Card>
      </Section>

      <Section title="清空个人数据" sub="不可恢复；重要内容请先导出备份">
        {confirmClear ? (
          <div className="u3-confirm stack stack--sm">
            <strong>确定清空你的全部数据？</strong>
            <p className="tiny">会删除历史、收藏、笔记、纠错、贡献草稿、家庭档案、商家端产品与版本，以及已保存的照片。</p>
            <div className="btn-row">
              <button type="button" className="btn btn--primary btn--sm" onClick={() => void clearAll()}>
                <Icon name="trash" size={16} />
                确认清空
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmClear(false)}>
                先不清空
              </button>
            </div>
          </div>
        ) : (
          <div className="btn-row">
            <button type="button" className="btn btn--ghost" onClick={() => setConfirmClear(true)}>
              <Icon name="trash" size={18} />
              清空个人数据
            </button>
          </div>
        )}
      </Section>

      <Disclaimer kind="user" />
    </div>
  )
}
