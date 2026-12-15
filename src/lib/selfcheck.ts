/**
 * 商家自查 —— 三项自查（声称 / 标签完整性 / 配料与致敏）+ 营养结构，汇总成三级修正清单。
 * 只用同一套规则引擎与标准条款，不出结论性定性。
 */
import { buildCitation, evaluateProduct, hasHydrogenatedOil, per100Nutrient, basisType, splitClaimsByRule } from './engine'
import { BUSINESS_TYPES, type BusinessTypeInfo } from './models'
import type { MerchantBusiness, MerchantProduct } from './models'
import type { Citation, ProductEvaluation } from './types'

export type FixLevel = 'must' | 'should' | 'tip'
export type FixArea = 'claim' | 'label' | 'ingredients' | 'nutrition'

export interface FixItem {
  id: string
  level: FixLevel
  area: FixArea
  title: string
  problem: string
  basis: string
  suggestion: string
  citations: Citation[]
}

export interface LabelField {
  key: string
  label: string
  clause: string
  present: boolean
  value?: string
  note?: string
  level: FixLevel
}

export interface SelfCheck {
  evaluation: ProductEvaluation
  labelFields: LabelField[]
  fixes: FixItem[]
  counts: Record<FixLevel, number>
  businessType: BusinessTypeInfo
  /** 适用 / 不适用的检查项 */
  applicable: string[]
  notApplicable: string[]
}

const GB7718 = 'GB 7718—2011'
const GB28050 = 'GB 28050—2011'

export function runSelfCheck(p: MerchantProduct, business?: MerchantBusiness | null): SelfCheck {
  const evaluation = evaluateProduct({
    id: p.id,
    name: p.name,
    spec: p.spec || undefined,
    category: p.category || undefined,
    basis: p.basis,
    nutrition: p.nutrition,
    ingredientsText: p.ingredientsText,
    claims: p.claims,
    allergens: p.allergenDeclared,
    source: 'merchant',
    reviewed: false,
    shopName: business?.shopName,
  })

  const type = BUSINESS_TYPES.find((t) => t.id === (business?.type ?? 'prepackaged')) ?? BUSINESS_TYPES[0]
  const prepackaged = type.id === 'prepackaged'
  const fixes: FixItem[] = []

  /* ---- 声称 ---- */
  // 只对已收录规则、可核对的声称生成修正项；未收录规则的宣传语只记录原文
  for (const c of splitClaimsByRule(evaluation.claims).ruled) {
    if (c.current.status === 'not_meets') {
      fixes.push({
        id: `claim-${c.claimText}`,
        level: 'must',
        area: 'claim',
        title: `「${c.claimText}」与标签信息冲突`,
        problem: c.current.reason,
        basis: 'GB 28050 附录 C / GB 7718 4.1.4',
        suggestion: '改用可核对的表述，例如把含量直接写出来：“糖 0 g/100 mL”。',
        citations: c.current.citations,
      })
    } else if (c.current.status === 'needs_check') {
      fixes.push({
        id: `claim-${c.claimText}`,
        level: 'should',
        area: 'claim',
        title: `「${c.claimText}」需核对`,
        problem: c.current.reason,
        basis: c.current.citations[0] ? `${c.current.citations[0].standardCode} ${c.current.citations[0].clause}` : 'GB 7718 4.1.4.2',
        suggestion: '把所强调配料在成品中的含量标出来，或核对附加条件。',
        citations: c.current.citations,
      })
    } else if (c.current.status === 'insufficient_evidence') {
      fixes.push({
        id: `claim-${c.claimText}`,
        level: 'should',
        area: 'claim',
        title: `「${c.claimText}」缺数据`,
        problem: c.current.reason,
        basis: 'GB 28050 附录 C',
        suggestion: `补充${(c.current.missing ?? ['相关标示值']).join('、')}后再核验。`,
        citations: c.current.citations,
      })
    }
    if (c.next.status !== c.current.status) {
      fixes.push({
        id: `claim-next-${c.claimText}`,
        level: 'tip',
        area: 'claim',
        title: `「${c.claimText}」按 2025 新标结论会变`,
        problem: c.next.reason,
        basis: 'GB 7718—2025 4.4.2 / GB 28050—2025（2027-03-16 实施）',
        suggestion: '改版前先看新标口径，避免 2027 年换包装时返工。',
        citations: c.next.citations,
      })
    }
  }

  /* ---- 标签完整性 ---- */
  const labelFields: LabelField[] = prepackaged
    ? [
        { key: 'name', label: '食品名称', clause: 'GB 7718 4.1.1', present: Boolean(p.name.trim()), value: p.name, level: 'must' },
        { key: 'ingredients', label: '配料表', clause: 'GB 7718 4.1.2', present: Boolean(p.ingredientsText.trim()), value: p.ingredientsText ? `${p.ingredientsText.slice(0, 40)}${p.ingredientsText.length > 40 ? '…' : ''}` : undefined, level: 'must' },
        {
          key: 'net',
          label: '净含量和规格',
          clause: 'GB 7718 4.1.3',
          present: Boolean(p.basis.netContent || /\d+\s*(g|kg|mL|L|ml)/.test(p.spec)),
          value: p.basis.netContent ? `${p.basis.netContent} ${p.basis.netUnit === 'ml' ? 'mL' : 'g'}` : p.spec,
          level: 'must',
        },
        { key: 'producer', label: '生产者名称、地址和联系方式', clause: 'GB 7718 4.1.6', present: false, note: '包装上自行确认，本工具不采集', level: 'tip' },
        { key: 'date', label: '生产日期、保质期与贮存条件', clause: 'GB 7718 4.1.7', present: false, note: '包装上自行确认，本工具不采集', level: 'tip' },
        { key: 'license', label: '食品生产许可证编号', clause: 'GB 7718 4.1.6.3', present: false, note: '包装上自行确认，本工具不采集', level: 'tip' },
        { key: 'standard', label: '产品标准代号', clause: 'GB 7718 4.1.5', present: false, note: '包装上自行确认，本工具不采集', level: 'tip' },
      ]
    : [
        { key: 'name', label: '品名', clause: '公示要求', present: Boolean(p.name.trim()), value: p.name, level: 'must' },
        { key: 'ingredients', label: '配料公示', clause: '公示要求', present: Boolean(p.ingredientsText.trim()), value: p.ingredientsText ? `${p.ingredientsText.slice(0, 40)}…` : undefined, level: 'must' },
        { key: 'spec', label: '规格 / 份量说明', clause: '公示要求', present: Boolean(p.spec.trim() || p.basis.netContent), value: p.spec, level: 'should' },
        { key: 'storage', label: '储存与食用说明', clause: '公示要求', present: false, note: '请在公示页或店内自行说明', level: 'tip' },
      ]

  for (const f of labelFields) {
    if (f.present || f.level === 'tip') continue
    fixes.push({
      id: `label-${f.key}`,
      level: f.level,
      area: 'label',
      title: `缺「${f.label}」`,
      problem: `标签完整性检查里，「${f.label}」这一项没有内容。`,
      basis: f.clause,
      suggestion: `补上「${f.label}」后再生成公示码。`,
      citations: prepackaged ? [buildCitation(GB7718, f.clause.replace('GB 7718 ', ''))] : [],
    })
  }

  /* ---- 配料与致敏 ---- */
  const declared = new Set(p.allergenDeclared)
  for (const hit of evaluation.allergens) {
    if (declared.has(hit.classId)) continue
    fixes.push({
      id: `allergen-${hit.classId}`,
      level: hit.confidence === 'high' ? 'must' : 'should',
      area: 'ingredients',
      title: `配料含「${hit.className}」，未在致敏提示中声明`,
      problem: `配料表出现“${hit.term}”，属于${hit.className}${hit.confidence === 'check' ? '（需核对来源）' : ''}。`,
      basis: prepackaged ? 'GB 7718 4.4.3（致敏物质标示）' : '致敏物质提示',
      suggestion: `在致敏提示中加上“${hit.className}”，或在配料表里写清来源。`,
      citations: prepackaged ? [buildCitation(GB7718, '4.4.3')] : [],
    })
  }

  if (!p.ingredientsText.trim()) {
    fixes.push({
      id: 'ingredients-empty',
      level: 'must',
      area: 'ingredients',
      title: '配料表为空',
      problem: '没有配料表，配料与致敏检查无法进行。',
      basis: prepackaged ? 'GB 7718 4.1.2' : '公示要求',
      suggestion: '照包装抄录配料表，括号里的内容一并写上。',
      citations: prepackaged ? [buildCitation(GB7718, '4.1.2')] : [],
    })
  }

  const additiveCount = evaluation.ingredients.filter((n) => n.kind === 'additive').length
  if (additiveCount) {
    fixes.push({
      id: 'additives-scope',
      level: 'tip',
      area: 'ingredients',
      title: `配料含 ${additiveCount} 种食品添加剂`,
      problem: '本工具只解释添加剂的功能类别，不判断使用范围与用量。',
      basis: 'GB 2760',
      suggestion: '请自行核对 GB 2760 中对应食品类别的使用范围与最大使用量。',
      citations: [],
    })
  }

  /* ---- 营养结构 ---- */
  if (prepackaged) {
    const required: { key: string; label: string }[] = [
      { key: 'energy', label: '能量' },
      { key: 'protein', label: '蛋白质' },
      { key: 'fat', label: '脂肪' },
      { key: 'carb', label: '碳水化合物' },
      { key: 'sodium', label: '钠' },
    ]
    const missing = required.filter((r) => per100Nutrient({ ...evaluation.product }, r.key) === null).map((r) => r.label)
    if (missing.length) {
      fixes.push({
        id: 'nutrition-missing',
        level: 'must',
        area: 'nutrition',
        title: `营养成分表缺「${missing.join('、')}」`,
        problem: '预包装食品的强制标示项不齐。',
        basis: 'GB 28050 4.2',
        suggestion: '补齐强制标示项；饱和脂肪、糖、反式脂肪按条件标示。',
        citations: [buildCitation(GB28050, '4.2')],
      })
    }
    const hydro = hasHydrogenatedOil(evaluation.product)
    if (hydro && per100Nutrient(evaluation.product, 'transFat') === null) {
      fixes.push({
        id: 'nutrition-transfat',
        level: 'must',
        area: 'nutrition',
        title: '配料含氢化油，但未标示反式脂肪酸',
        problem: `配料表出现“${hydro}”。`,
        basis: 'GB 28050 4.2',
        suggestion: '标示反式脂肪酸含量；使用量 ≤0.3 g/100 g(mL) 时可标示为 0。',
        citations: [buildCitation(GB28050, '4.2')],
      })
    }
  }

  if (basisType(evaluation.product) === 'serving' && !p.basis.servingSize) {
    fixes.push({
      id: 'basis-serving',
      level: 'must',
      area: 'nutrition',
      title: '按份标示但缺每份的量',
      problem: '没有每份的量，营养数值无法折算到每 100 g(mL)。',
      basis: 'GB 28050 4.2',
      suggestion: '写明每份的量（g 或 mL）。',
      citations: [buildCitation(GB28050, '4.2')],
    })
  }

  if (evaluation.energyCheck?.tip) {
    fixes.push({
      id: 'energy-check',
      level: 'tip',
      area: 'nutrition',
      title: '能量算术校验提示',
      problem: evaluation.energyCheck.tip,
      basis: 'GB 28050 问答',
      suggestion: '核对能量与蛋白质、脂肪、碳水是否对应。',
      citations: [],
    })
  }

  const counts: Record<FixLevel, number> = { must: 0, should: 0, tip: 0 }
  for (const f of fixes) counts[f.level] += 1

  return {
    evaluation,
    labelFields,
    fixes,
    counts,
    businessType: type,
    applicable: type.applicable,
    notApplicable: type.notApplicable,
  }
}

export const LEVEL_LABEL: Record<FixLevel, string> = { must: '必改', should: '建议改', tip: '提示' }
