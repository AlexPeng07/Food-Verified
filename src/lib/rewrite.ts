/**
 * 声称改写建议 —— 每条声称固定给 3 种替代表述（09 §3.6）。
 * 只做语言替换：数值一律取自标签本身与规则引擎的换算结果，不新增、不修改任何数值事实。
 */
import { NUTRIENT_LABEL, NUTRIENT_UNIT, basisType, fmtNum, netContentOf, per100Nutrient, per100Text, rawNutrient } from './engine'
import type { ClaimEvaluation, ProductData } from './types'

export interface ClaimRewrite {
  key: string
  title: string
  text: string
}

const PREFIX_TO_NUTRIENT: Record<string, string> = {
  sugar: 'sugar',
  sodium: 'sodium',
  fat: 'fat',
  satfat: 'saturatedFat',
  transfat: 'transFat',
  cholesterol: 'cholesterol',
  protein: 'protein',
  fiber: 'fiber',
  energy: 'energy',
}

function digitsOf(key: string): number {
  return key === 'energy' || key === 'sodium' || key === 'cholesterol' ? 0 : 1
}

function clip(text: string, max: number): string {
  const t = text.trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

function quantAlternatives(ev: ClaimEvaluation, product: ProductData, key: string): ClaimRewrite[] {
  const label = ev.nutrientLabel ?? NUTRIENT_LABEL[key] ?? key
  const unit = NUTRIENT_UNIT[key] ?? ''
  const digits = digitsOf(key)
  const per = per100Text(product)
  const p100 = per100Nutrient(product, key)
  const raw = rawNutrient(product, key)
  const claim = clip(ev.claimText, 24)

  if (p100 === null) {
    return [
      { key: 'drop', title: '先补标示', text: `去掉「${claim}」，先补充标示${label}含量。` },
      { key: 'table', title: '补进营养表', text: `在营养成分表补上${label}后再判断是否保留这条表述。` },
      { key: 'neutral', title: '暂不使用', text: `暂不使用「${ev.label}」声称，保留其余营养项目。` },
    ]
  }

  const value = ev.valueText ?? `${fmtNum(p100, digits)} ${unit}/${per}`
  const first: ClaimRewrite = { key: 'quant', title: '定量标示', text: `${label} ${value}` }

  let second: ClaimRewrite
  const basis = basisType(product)
  if (basis === 'serving' && product.basis.servingSize && raw !== null) {
    const servingUnit = String(product.basis.servingUnit ?? 'g').toLowerCase() === 'ml' ? 'mL' : 'g'
    second = {
      key: 'serving',
      title: '按份表述',
      text: `每份（${product.basis.servingSize} ${servingUnit}）含${label} ${fmtNum(raw, digits)} ${unit}`,
    }
  } else {
    const net = netContentOf(product)
    if (net) {
      const netUnit = net.unit === 'ml' ? 'mL' : 'g'
      second = {
        key: 'pack',
        title: '整包表述',
        text: `整包（${net.value} ${netUnit}）含${label} ${fmtNum((p100 * net.value) / 100, digits)} ${unit}`,
      }
    } else {
      second = { key: 'per100', title: '每 100 表述', text: `每 ${per} 含${label} ${fmtNum(p100, digits)} ${unit}` }
    }
  }

  let third: ClaimRewrite
  const status = ev.current.status
  if (status === 'meets') {
    third = { key: 'claim', title: '带上标示值', text: `${claim}（${label} ${value}）` }
  } else if (status === 'needs_check') {
    third = {
      key: 'hold',
      title: '先补齐条件',
      text: `暂不单独使用「${claim}」，先标明「${label} ${value}」并核对限制性条件。`,
    }
  } else if (status === 'not_meets') {
    third = {
      key: 'wrong',
      title: '撤掉含量声称',
      text: `撤掉「${claim}」，仅标示：${label} ${value}`,
    }
  } else {
    const missing = ev.current.missing?.length ? ev.current.missing.join('、') : label
    third = { key: 'hold', title: '先补齐条件', text: `暂不使用「${claim}」，补充${missing}后再评估。` }
  }

  return [first, second, third]
}

function sucroseAlternatives(ev: ClaimEvaluation, product: ProductData): ClaimRewrite[] {
  const per = per100Text(product)
  const sucrose = per100Nutrient(product, 'sucrose')
  const sugar = per100Nutrient(product, 'sugar')
  const claim = clip(ev.claimText, 24)
  const ing = clip(product.ingredientsText, 48)
  const sugarLine = sugar !== null ? `糖 ${fmtNum(sugar, 1)} g/${per}` : ''

  const first: ClaimRewrite = {
    key: 'quant',
    title: '定量标示',
    text: sucrose !== null ? `蔗糖 ${fmtNum(sucrose, 1)} g/${per}` : sugarLine || '不写含量声称，保留配料表原文',
  }
  const second: ClaimRewrite = {
    key: 'ingredients',
    title: '只列配料',
    text: ing ? `配料表：${ing}` : '先补充配料表，再决定是否保留这句表述。',
  }
  let third: ClaimRewrite
  if (ev.current.status === 'meets' && sucrose !== null) {
    third = { key: 'claim', title: '带上标示值', text: `0 蔗糖（蔗糖 ${fmtNum(sucrose, 1)} g/${per}）` }
  } else if (sucrose !== null) {
    third = { key: 'hold', title: '补全再使用', text: `补充标示“蔗糖 ${fmtNum(sucrose, 1)} g/${per}”后再决定是否保留` }
  } else {
    third = { key: 'hold', title: '补全再使用', text: `补充标示蔗糖含量后再使用「${claim}」` }
  }
  return [first, second, third]
}

function noAddedAlternatives(ev: ClaimEvaluation, product: ProductData): ClaimRewrite[] {
  const ing = clip(product.ingredientsText, 48)
  const claim = clip(ev.claimText, 24)
  const nextBlocked = ev.next.status === 'not_meets'
  return [
    {
      key: 'ingredients',
      title: '只列配料',
      text: ing ? `配料表：${ing}` : '先补充配料表，再决定是否保留这句表述。',
    },
    { key: 'drop', title: '去掉不添加', text: `去掉「${claim}」，不单独强调“不添加”。` },
    {
      key: 'basis',
      title: '标准口径',
      text: nextBlocked
        ? `2027-03-16 起不得使用「${claim}」，改版时请换成配料表或具体含量标示。`
        : `如保留，按 GB 7718—2011 4.1.4.2 定量标示所强调配料的含量。`,
    },
  ]
}

function nonFriedAlternatives(product: ProductData): ClaimRewrite[] {
  const per = per100Text(product)
  const fat = per100Nutrient(product, 'fat')
  return [
    { key: 'drop', title: '去掉非油炸', text: '去掉「非油炸」，保留配料表与营养成分表原文。' },
    {
      key: 'fat',
      title: '改为脂肪含量',
      text: fat !== null ? `每 ${per} 含脂肪 ${fmtNum(fat, 1)} g` : '补充标示脂肪含量后再描述油脂情况。',
    },
    { key: 'process', title: '注明工艺', text: '改为标注具体加工方式（以厂家工艺说明为准），不使用「非油炸」。' },
  ]
}

function unknownAlternatives(ev: ClaimEvaluation): ClaimRewrite[] {
  const claim = clip(ev.claimText, 24)
  return [
    { key: 'fact', title: '事实描述', text: `去掉「${claim}」，只保留配料表与营养成分表原文。` },
    { key: 'quant', title: '换为数值', text: '把主观评价换成营养成分表上的具体数值（如能量、糖、钠）。' },
    { key: 'check', title: '先核对表述', text: `「${claim}」不在已核对规则内，建议以包装原文和标准条款为准。` },
  ]
}

/**
 * 每条声称固定返回 3 种替代表述；只替换语言，不改动任何数值事实。
 */
export function suggestClaimAlternatives(ev: ClaimEvaluation, product: ProductData): ClaimRewrite[] {
  if (!ev.ruleId) return unknownAlternatives(ev)
  if (ev.ruleId === 'sucrose.free') return sucroseAlternatives(ev, product)
  if (ev.ruleId === 'no_added') return noAddedAlternatives(ev, product)
  if (ev.ruleId === 'nonfried') return nonFriedAlternatives(product)
  const prefix = ev.ruleId.split('.')[0]
  const key = PREFIX_TO_NUTRIENT[prefix]
  if (key) return quantAlternatives(ev, product, key)
  return unknownAlternatives(ev)
}
