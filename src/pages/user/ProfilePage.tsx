import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/u4.css'
import { FeatureIcon, Icon } from '../../components/Icons'
import { MascotNote } from '../../components/Mascot'
import { EmptyState, ErrorState } from '../../components/States'
import { Card, Disclaimer, Field, Notice, PageHead, Section, Segmented, SourceBadge } from '../../components/ui'
import { toast } from '../../components/Toast'
import { COPY } from '../../lib/copy'
import { getProfile, saveProfile, type ProfileMember } from '../../lib/models'
import { allergenClasses, allergenStandard, growthBmi, growthBmiSource, profileTargets } from '../../lib/seed'
import { readKV, storageAvailable, uid, writeKV } from '../../lib/store'

/**
 * 身体档案 `/profile` —— 09 §2.31
 * 只做记录、单位换算与参考区间对照；不给诊断，不给减重方案。
 * 本页同时导出 /analysis 与 /goals 复用的档案读取与换算函数。
 */

/* ============ 结构化字段（不接收自由文本） ============ */

export type GoalId = 'maintain' | 'lose' | 'gain'
export type SpecialId = 'pregnant' | 'lactating' | 'chronic'

export interface MemberExtra {
  waistCm: number | null
  neckCm: number | null
  hipCm: number | null
  goal: GoalId
  special: SpecialId[]
}

export const EMPTY_EXTRA: MemberExtra = { waistCm: null, neckCm: null, hipCm: null, goal: 'maintain', special: [] }

const CURRENT_KEY = 'profile:current'
const EXTRA_KEY = 'profile:extra'
const MAX_MEMBERS = 5
const LABELS = ['我自己', '家人 A', '家人 B', '家人 C', '家人 D']

const SPECIALS: { id: SpecialId; label: string }[] = [
  { id: 'pregnant', label: '孕期' },
  { id: 'lactating', label: '哺乳期' },
  { id: 'chronic', label: '慢病' },
]

const ACTIVITY: { value: ProfileMember['activity']; short: string }[] = [
  { value: 'light', short: '轻度' },
  { value: 'moderate', short: '中度' },
  { value: 'active', short: '高度' },
]

/* ============ 供其它页面复用 ============ */

export function fmt(v: number | null, digits = 1): string {
  if (v === null || !Number.isFinite(v)) return '—'
  return String(Number(v.toFixed(digits)))
}

export function readExtra(id: string): MemberExtra {
  const all = readKV<Record<string, MemberExtra>>(EXTRA_KEY, {})
  return all[id] ?? EMPTY_EXTRA
}

export function currentMember(): ProfileMember | null {
  const { members } = getProfile()
  const id = readKV<string>(CURRENT_KEY, '')
  return members.find((m) => m.id === id) ?? members[0] ?? null
}

export interface ProfileCalc {
  bmi: number | null
  bmiNote: string
  band: { label: string; note: string; source: string } | null
  marks: number[]
  weightRange: [number, number] | null
  bodyFat: number | null
  bodyFatNote: string | null
  bmr: number | null
  bmrNote: string
  activityLabel: string
  activityFactor: number
  goalLabel: string
  goalFactor: number
  personalize: boolean
  energy: number | null
  protein: [number, number] | null
  fat: [number, number] | null
  carb: [number, number] | null
  addedSugarMax: number | null
  isMinor: boolean
}

const SCALE_MIN = 14
const SCALE_MAX = 36

export function calcProfile(m: ProfileMember, x: MemberExtra): ProfileCalc {
  const h = m.heightCm
  const w = m.weightKg
  const age = m.age
  const isMinor = age !== null && age < 18

  const rawBmi = h && w && h > 0 ? w / (h / 100) ** 2 : null
  const bmi = rawBmi === null ? null : Number(rawBmi.toFixed(1))

  let band: ProfileCalc['band'] = null
  let bmiNote = '填上身高和体重就能算 BMI。'
  let marks: number[] = []

  if (bmi !== null) {
    if (isMinor && age !== null) {
      const half = Math.floor(age * 2) / 2
      const row = growthBmi.find((g) => g.age === half)
      const cut = row ? (m.sex === 'female' ? row.female : row.male) : null
      if (!row || !cut) {
        bmiNote = age < 6 ? 'WS/T 586 界值表从 6 岁开始，这一年龄暂无界值。' : '这一年龄段暂无界值数据。'
      } else {
        marks = [cut.overweight, cut.obese]
        if (bmi >= cut.obese) band = { label: '肥胖', note: `BMI ≥ ${cut.obese}`, source: growthBmiSource }
        else if (bmi >= cut.overweight) band = { label: '超重', note: `${cut.overweight} ≤ BMI < ${cut.obese}`, source: growthBmiSource }
        else band = { label: '低于超重界值', note: `BMI < ${cut.overweight}`, source: growthBmiSource }
      }
    } else {
      const hit = profileTargets.bmiAdult.find((b) => b.max === null || bmi < b.max)
      if (hit) band = { label: hit.label, note: hit.note, source: profileTargets.sources[0] }
      marks = [profileTargets.bmiAdult[0]?.max ?? 18.5, profileTargets.bmiAdult[1]?.max ?? 24]
    }
  }

  const adultLo = profileTargets.bmiAdult[0]?.max ?? 18.5
  const adultHi = profileTargets.bmiAdult[1]?.max ?? 24
  const weightRange: [number, number] | null = !isMinor && h && h > 0 ? [Number(((adultLo * h * h) / 10000).toFixed(1)), Number(((adultHi * h * h) / 10000).toFixed(1))] : null

  let bodyFat: number | null = null
  let bodyFatNote: string | null = null
  if (!h || !x.waistCm || !x.neckCm || !m.sex) {
    bodyFatNote = '需要身高、腰围、颈围（女性另需臀围）。'
  } else if (m.sex === 'male') {
    const d = x.waistCm - x.neckCm
    if (d <= 0) bodyFatNote = '腰围需大于颈围才能估算。'
    else bodyFat = 495 / (1.0324 - 0.19077 * Math.log10(d) + 0.15456 * Math.log10(h)) - 450
  } else if (!x.hipCm) {
    bodyFatNote = '女性估算需要臀围。'
  } else {
    const d = x.waistCm + x.hipCm - x.neckCm
    if (d <= 0) bodyFatNote = '腰围 + 臀围需大于颈围才能估算。'
    else bodyFat = 495 / (1.29579 - 0.35004 * Math.log10(d) + 0.221 * Math.log10(h)) - 450
  }
  if (bodyFat !== null && (!Number.isFinite(bodyFat) || bodyFat <= 0 || bodyFat > 70)) {
    bodyFat = null
    bodyFatNote = '数值超出常见范围，请核对围度后重算。'
  }

  let bmr: number | null = null
  let bmrNote = '需要身高、体重、年龄和性别。'
  if (h && w && age !== null && m.sex) {
    bmr = 10 * w + 6.25 * h - 5 * age + (m.sex === 'male' ? 5 : -161)
    if (bmr <= 0) {
      bmr = null
      bmrNote = '数值超出常见范围，请核对身高、体重和年龄。'
    } else {
      bmrNote = m.sex === 'male' ? profileTargets.formulas.bmrMifflin.male : profileTargets.formulas.bmrMifflin.female
    }
  }

  const act = profileTargets.activityFactors.find((f) => f.id === m.activity)
  const activityFactor = act?.factor ?? 1.375
  const goal = profileTargets.goals.find((g) => g.id === x.goal)
  const goalFactor = goal?.energyFactor ?? 1

  const personalize = !isMinor && x.special.length === 0
  const energy = personalize && bmr !== null ? Math.round(bmr * activityFactor * goalFactor) : null

  const macros = profileTargets.macros
  const gramRange = (pct: number[], kcalPerG: number): [number, number] | null =>
    energy === null ? null : [Math.round((energy * pct[0]) / 100 / kcalPerG), Math.round((energy * pct[1]) / 100 / kcalPerG)]

  return {
    bmi,
    bmiNote,
    band,
    marks,
    weightRange,
    bodyFat,
    bodyFatNote,
    bmr,
    bmrNote,
    activityLabel: act?.label ?? '轻度活动（每周 1–3 次）',
    activityFactor,
    goalLabel: goal?.label ?? '维持体重',
    goalFactor,
    personalize,
    energy,
    protein: gramRange(macros.proteinPct, 4),
    fat: gramRange(macros.fatPct, 9),
    carb: gramRange(macros.carbPct, 4),
    addedSugarMax: energy === null ? null : Math.round((energy * macros.addedSugarPctMax) / 100 / 4),
    isMinor,
  }
}

/* ============ 页面 ============ */

function num(v: string): number | null {
  if (v.trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export default function ProfilePage() {
  const [storageOk, setStorageOk] = useState(() => storageAvailable())
  const [profile, setProfile] = useState(() => getProfile())
  const [currentId, setCurrentId] = useState(() => readKV<string>(CURRENT_KEY, ''))
  const [extras, setExtras] = useState<Record<string, MemberExtra>>(() => readKV<Record<string, MemberExtra>>(EXTRA_KEY, {}))
  const [confirmDelete, setConfirmDelete] = useState(false)

  const members = profile.members
  const member = members.find((m) => m.id === currentId) ?? members[0] ?? null
  const extra: MemberExtra = member ? extras[member.id] ?? EMPTY_EXTRA : EMPTY_EXTRA
  const calc = useMemo(() => (member ? calcProfile(member, extra) : null), [member, extra])

  const setMember = (patch: Partial<ProfileMember>) => {
    if (!member) return
    const next = { ...profile, members: members.map((m) => (m.id === member.id ? { ...m, ...patch } : m)) }
    setProfile(next)
    saveProfile(next)
  }

  const setExtra = (patch: Partial<MemberExtra>) => {
    if (!member) return
    const next = { ...extras, [member.id]: { ...extra, ...patch } }
    setExtras(next)
    writeKV(EXTRA_KEY, next)
  }

  const selectMember = (id: string) => {
    setCurrentId(id)
    writeKV(CURRENT_KEY, id)
    setConfirmDelete(false)
  }

  const addMember = () => {
    if (members.length >= MAX_MEMBERS) return
    const label = LABELS.find((l) => !members.some((m) => m.label === l)) ?? `成员 ${members.length + 1}`
    const next: ProfileMember = { id: uid(), label, age: null, sex: null, heightCm: null, weightKg: null, activity: 'light', allergens: [] }
    const nextProfile = { ...profile, members: [...members, next] }
    setProfile(nextProfile)
    saveProfile(nextProfile)
    selectMember(next.id)
    toast(`已添加「${label}」`)
  }

  const removeMember = () => {
    if (!member) return
    const nextMembers = members.filter((m) => m.id !== member.id)
    const nextProfile = { ...profile, members: nextMembers }
    setProfile(nextProfile)
    saveProfile(nextProfile)
    const nextExtras = { ...extras }
    delete nextExtras[member.id]
    setExtras(nextExtras)
    writeKV(EXTRA_KEY, nextExtras)
    setConfirmDelete(false)
    selectMember(nextMembers[0]?.id ?? '')
    toast('已删除该成员')
  }

  if (!storageOk) {
    return (
      <div className="stack stack--lg">
        <PageHead eyebrow="身体档案" title="身体档案" lead="只做记录、单位换算与参考区间对照。" />
        <Card>
          <ErrorState
            title="暂时读不到数据存储"
            text="浏览器禁用了站点存储，档案内容只在本次会话有效。允许站点存储后可以重试。"
            onRetry={() => setStorageOk(storageAvailable())}
            detail="storageAvailable() 探测失败：localStorage 读写不可用。"
          />
        </Card>
        <Disclaimer kind="user" />
      </div>
    )
  }

  return (
    <div className="stack stack--lg">
      <PageHead
        eyebrow="身体档案"
        title="身体档案"
        lead="填好身高和体重，马上看到 BMI、体重区间与每日参考；年龄、围度与活动量可随时补充。"
        right={
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn btn--soft btn--sm" to="/weight">
              体重趋势
            </Link>
            <Link className="btn btn--ghost btn--sm" to="/analysis">
              去个性化分析
            </Link>
          </div>
        }
      />

      <Notice tone="sand">
        {COPY.localOnly} 以下数据仅用于生成参考区间，不会对外公开。
      </Notice>

      {members.length === 0 || !member || !calc ? (
        <Card>
          <EmptyState
            art="box"
            title="还没有成员档案"
            text="先加一个成员，填上身高、体重和年龄，就能看到参考区间对照。"
            actions={
              <button type="button" className="btn btn--primary btn--sm" onClick={addMember}>
                <Icon name="plus" size={18} />
                添加第一个成员
              </button>
            }
          />
        </Card>
      ) : (
        <>
          <Section title="家庭成员" sub={`最多 ${MAX_MEMBERS} 个，切换后全站提示同步`}>
            <Card className="stack stack--sm">
              <div className="u4-members" role="group" aria-label="切换当前成员">
                {members.map((m) => (
                  <button key={m.id} type="button" className="u4-member" aria-pressed={m.id === member.id} onClick={() => selectMember(m.id)}>
                    {m.label}
                    <span className="u4-member__meta">
                      {m.age !== null ? `${m.age} 岁` : '年龄未填'} · {m.heightCm !== null ? `${m.heightCm} cm` : '身高未填'}
                    </span>
                  </button>
                ))}
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn--soft btn--sm" onClick={addMember} disabled={members.length >= MAX_MEMBERS}>
                  <Icon name="plus" size={18} />
                  添加成员
                </button>
                {confirmDelete ? (
                  <>
                    <button type="button" className="btn btn--primary btn--sm" onClick={removeMember}>
                      确认删除「{member.label}」
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDelete(false)}>
                      取消
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDelete(true)}>
                    <Icon name="trash" size={18} />
                    删除当前成员
                  </button>
                )}
              </div>
              {members.length >= MAX_MEMBERS ? <p className="tiny">已达到 {MAX_MEMBERS} 个成员上限。</p> : null}
            </Card>
          </Section>

          <Section title="基础指标" sub="输入即算，不需要点计算">
            <Card className="stack">
              <Field label="性别" hint="体脂率与基础代谢的公式按性别不同">
                <Segmented
                  value={member.sex ?? 'unset'}
                  ariaLabel="性别"
                  options={[
                    { value: 'male', label: '男' },
                    { value: 'female', label: '女' },
                    { value: 'unset', label: '暂不填' },
                  ]}
                  onChange={(v) => setMember({ sex: v === 'unset' ? null : v })}
                />
              </Field>

              <div className="u4-form">
                <Field label="年龄（岁）" htmlFor="p-age" hint="未满 18 岁改用儿童青少年界值">
                  <input
                    id="p-age"
                    className="input num"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={120}
                    value={member.age ?? ''}
                    onChange={(e) => setMember({ age: num(e.target.value) })}
                  />
                </Field>
                <Field label="身高（cm）" htmlFor="p-height">
                  <input
                    id="p-height"
                    className="input num"
                    type="number"
                    inputMode="decimal"
                    min={30}
                    max={250}
                    value={member.heightCm ?? ''}
                    onChange={(e) => setMember({ heightCm: num(e.target.value) })}
                  />
                </Field>
                <Field label="体重（kg）" htmlFor="p-weight" hint="想按天记录变化，可去「体重趋势」">
                  <input
                    id="p-weight"
                    className="input num"
                    type="number"
                    inputMode="decimal"
                    min={2}
                    max={300}
                    value={member.weightKg ?? ''}
                    onChange={(e) => setMember({ weightKg: num(e.target.value) })}
                  />
                </Field>
              </div>
            </Card>
          </Section>

          <Section title="围度" sub="只用于体脂率估算，可留空">
            <Card className="stack">
              <div className="u4-form">
                <Field label="腰围（cm）" htmlFor="p-waist">
                  <input
                    id="p-waist"
                    className="input num"
                    type="number"
                    inputMode="decimal"
                    min={20}
                    max={200}
                    value={extra.waistCm ?? ''}
                    onChange={(e) => setExtra({ waistCm: num(e.target.value) })}
                  />
                </Field>
                <Field label="颈围（cm）" htmlFor="p-neck">
                  <input
                    id="p-neck"
                    className="input num"
                    type="number"
                    inputMode="decimal"
                    min={15}
                    max={80}
                    value={extra.neckCm ?? ''}
                    onChange={(e) => setExtra({ neckCm: num(e.target.value) })}
                  />
                </Field>
                {member.sex === 'female' ? (
                  <Field label="臀围（cm）" htmlFor="p-hip">
                    <input
                      id="p-hip"
                      className="input num"
                      type="number"
                      inputMode="decimal"
                      min={30}
                      max={200}
                      value={extra.hipCm ?? ''}
                      onChange={(e) => setExtra({ hipCm: num(e.target.value) })}
                    />
                  </Field>
                ) : null}
              </div>
              {member.sex !== 'female' ? <p className="tiny">女性估算体脂率时需要臀围，选「女」后会出现这一项。</p> : null}
            </Card>
          </Section>

          <Section title="活动量与目标" sub="只影响参考能量的换算系数">
            <Card className="stack">
              <Field label="活动量" hint={calc.activityLabel}>
                <Segmented
                  value={member.activity}
                  ariaLabel="活动量"
                  options={ACTIVITY.map((a) => ({ value: a.value, label: a.short }))}
                  onChange={(v) => setMember({ activity: v })}
                />
              </Field>

              {calc.isMinor ? (
                <p className="tiny">未满 18 岁按儿童青少年界值做对照。</p>
              ) : (
                <Field label="目标" hint={`参考系数 ${calc.goalFactor}（${calc.goalLabel}），供能量参考`}>
                  <Segmented
                    value={extra.goal}
                    ariaLabel="目标"
                    options={profileTargets.goals.map((g) => ({ value: g.id as GoalId, label: g.label }))}
                    onChange={(v) => setExtra({ goal: v })}
                  />
                </Field>
              )}

              <Field label="特殊情况" hint="勾选后不输出个性化能量目标，只显示参考值">
                <div className="u4-checkrow">
                  {SPECIALS.map((s) => {
                    const on = extra.special.includes(s.id)
                    return (
                      <label key={s.id} className="check">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => setExtra({ special: on ? extra.special.filter((x) => x !== s.id) : [...extra.special, s.id] })}
                        />
                        <span>{s.label}</span>
                      </label>
                    )
                  })}
                </div>
              </Field>
            </Card>
          </Section>

          <Section title="忌口" sub={`八类致敏物质，来自 ${allergenStandard}`}>
            <Card className="stack stack--sm">
              <div className="filters" role="group" aria-label="忌口多选">
                {allergenClasses.map((c) => {
                  const on = member.allergens.includes(c.id)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className="filter"
                      aria-pressed={on}
                      onClick={() => setMember({ allergens: on ? member.allergens.filter((x) => x !== c.id) : [...member.allergens, c.id] })}
                    >
                      {c.name}
                    </button>
                  )
                })}
              </div>
              <p className="tiny">
                已选 {member.allergens.length} 类。设置后在结果页与来做菜页面会出现提示条；未标注不等于不含，请以包装为准。
              </p>
            </Card>
          </Section>

          <Section title="参考区间对照" sub="输入即算，按公开公式与标准文本">
            <Card tape="center" className="stack stack--sm">
              <div className="row row--between">
                <h2 className="card__title">{member.label}</h2>
                <SourceBadge kind="ref" />
              </div>

              <div className="u4-figure">
                <div className="u4-figure__art">
                  <FeatureIcon name="human" size={88} />
                </div>
                <div className="u4-figure__main">
                  <div className="u4-big">
                    {calc.bmi === null ? '—' : calc.bmi.toFixed(1)}
                    <span className="u4-big__u">BMI（kg/m²）</span>
                  </div>
                  {calc.band ? (
                    <p className="muted">
                      对照区间：{calc.band.note} · 标准用词「{calc.band.label}」
                    </p>
                  ) : (
                    <p className="muted">{calc.bmiNote}</p>
                  )}
                  {calc.bmi !== null ? (
                    <div className="u4-scale">
                      <div className="bar" role="img" aria-label={`BMI ${calc.bmi} 在 ${SCALE_MIN} 到 ${SCALE_MAX} 刻度上的位置`}>
                        <div className="bar__fill" style={{ width: `${Math.max(0, Math.min(100, ((calc.bmi - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100))}%` }} />
                        {calc.marks.map((mk) => (
                          <span key={mk} className="bar__mark" style={{ left: `${((mk - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100}%` }} />
                        ))}
                      </div>
                      <div className="u4-scale__ticks">
                        <span>{SCALE_MIN}</span>
                        {calc.marks.map((mk) => (
                          <span key={mk}>界值 {mk}</span>
                        ))}
                        <span>{SCALE_MAX}</span>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="u4-rows">
                <div className="u4-row">
                  <span className="u4-row__k">体重区间折算</span>
                  <span className="u4-row__v">
                    {calc.weightRange ? `${calc.weightRange[0]}–${calc.weightRange[1]} kg` : '—'}
                  </span>
                  <span className="u4-row__note">
                    {calc.weightRange
                      ? `按成人 BMI ${profileTargets.bmiAdult[0]?.max ?? 18.5}–${profileTargets.bmiAdult[1]?.max ?? 24} 折算，仅提示。`
                      : '未满 18 岁不折算体重区间。'}
                  </span>
                </div>
                <div className="u4-row">
                  <span className="u4-row__k">体脂率估算</span>
                  <span className="u4-row__v">{calc.bodyFat === null ? '需要围度' : `${fmt(calc.bodyFat)} %`}</span>
                  <span className="u4-row__note">{calc.bodyFatNote ?? `公式：${member.sex === 'female' ? profileTargets.formulas.bodyFatNavy.female : profileTargets.formulas.bodyFatNavy.male}`}</span>
                </div>
                <div className="u4-row">
                  <span className="u4-row__k">基础代谢估算</span>
                  <span className="u4-row__v">{calc.bmr === null ? '—' : `${Math.round(calc.bmr)} kcal/天`}</span>
                  <span className="u4-row__note">Mifflin 公式：{calc.bmrNote}</span>
                </div>
                <div className="u4-row">
                  <span className="u4-row__k">每日能量参考</span>
                  <span className="u4-row__v">{calc.energy === null ? '仅参考值' : `${calc.energy} kcal/天`}</span>
                  <span className="u4-row__note">
                    {calc.energy === null
                      ? calc.isMinor
                        ? '未满 18 岁不设个性化能量目标。'
                        : '已勾选特殊情况，不设个性化能量目标。'
                      : `基础代谢 × 活动系数 ${calc.activityFactor} × 目标系数 ${calc.goalFactor}。`}
                  </span>
                </div>
                <div className="u4-row">
                  <span className="u4-row__k">蛋白质 / 脂肪 / 碳水</span>
                  <span className="u4-row__v">
                    {calc.protein && calc.fat && calc.carb ? `${calc.protein[0]}–${calc.protein[1]} / ${calc.fat[0]}–${calc.fat[1]} / ${calc.carb[0]}–${calc.carb[1]} g` : '—'}
                  </span>
                  <span className="u4-row__note">
                    供能比参考：蛋白质 {profileTargets.macros.proteinPct.join('–')}% · 脂肪 {profileTargets.macros.fatPct.join('–')}% · 碳水 {profileTargets.macros.carbPct.join('–')}%。
                  </span>
                </div>
                <div className="u4-row">
                  <span className="u4-row__k">钠 / 膳食纤维 / 添加糖</span>
                  <span className="u4-row__v">
                    ≤{profileTargets.macros.sodiumMg} mg / {profileTargets.macros.fiberG} g / {calc.addedSugarMax === null ? `≤${profileTargets.macros.addedSugarPctMax}% 能量` : `≤${calc.addedSugarMax} g`}
                  </span>
                  <span className="u4-row__note">钠与添加糖为上限，膳食纤维为参考值。</span>
                </div>
              </div>

              <p className="tiny">
                参考值来源：{profileTargets.sources.join('、')}
                {calc.band && calc.isMinor ? `；界值来源：${growthBmiSource}` : ''}。
              </p>
              <p className="tiny">{profileTargets.disclaimer}</p>
            </Card>
          </Section>

          <Card className="card--sunken">
            <MascotNote pose="think" text="我把身高体重换算成参考区间；数值有疑问时，可以结合专业人士的建议一起看。" />
          </Card>

          <Section title="接下来">
            <div className="btn-row">
              <Link className="btn btn--primary" to="/analysis">
                看今日对照
                <Icon name="arrow-right" size={18} />
              </Link>
              <Link className="btn btn--soft" to="/diary">
                记一餐
              </Link>
              <Link className="btn btn--ghost" to="/me">
                导出我的数据
              </Link>
            </div>
          </Section>
        </>
      )}

      <Disclaimer kind="user" />
    </div>
  )
}
