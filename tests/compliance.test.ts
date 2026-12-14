import { describe, expect, it } from 'vitest'
import { COPY, dataSourceLine } from '../src/lib/copy'
import { OUTCOME_LABEL } from '../src/components/Icons'
import { LEVEL_LABEL } from '../src/lib/selfcheck'

/**
 * 合规回归：固定文案与四态用词逐字锁定（15 §七 / §九）。
 * 这两组文案一旦被改写，就属于返工项，必须有测试挡住。
 */
describe('固定文案（15 §九）', () => {
  it('三条免责与商家自述一字不改', () => {
    expect(COPY.userDisclaimer).toBe('本工具仅比对包装标示值与公开标准文本，不构成检测、认证、医疗或法律意见。')
    expect(COPY.merchantDisclaimer).toBe('本报告基于你提供的标签信息与公开标准文本生成，不构成合规认证或法律意见。')
    expect(COPY.publicDisclaimer).toBe('本页为企业自查公示，非官方数字标签，不构成认证。')
    expect(COPY.merchantSelf).toBe('店名、地址、SC 编号由商家自行填写，平台未做核验。')
  })

  it('示例、识别失败、无结果、无档案文案一字不改', () => {
    expect(COPY.demoNote).toBe('示例数据，非真实商品，仅用于演示。')
    expect(COPY.recognizeFail).toBe('这三张图我们没读清。可以重拍，或直接手动录入。')
    expect(COPY.aiNoResult).toBe('档案里没有这条记录。你可以拍包装让我核验，或者直接核对包装原文。')
    expect(COPY.noArchive).toBe('这件商品还没有复核档案。')
  })

  it('判定留痕的行文格式固定', () => {
    expect(dataSourceLine('2026-12-13', 'rules-2026.12.13-draft', '示例数据')).toBe(
      '判定基准日 2026-12-13 · 规则版本 rules-2026.12.13-draft · 数据来源 示例数据',
    )
  })
})

describe('四态用词（15 §七）', () => {
  it('只有四种结论说法，外加不适用的中性说法', () => {
    expect(OUTCOME_LABEL).toEqual({
      meets: '符合',
      not_meets: '不满足',
      insufficient_evidence: '证据不足',
      needs_check: '需核对其他条件',
      not_applicable: '不适用',
    })
  })

  it('四态里不含合格、认证、安全等禁用说法', () => {
    const words = Object.values(OUTCOME_LABEL).join('')
    for (const w of ['合格', '达标', '认证', '安全', '放心吃']) {
      expect(words.includes(w)).toBe(false)
    }
  })
})

describe('三级修正用词（15 §6.3 / 09 §3.10）', () => {
  it('修正清单固定为必改 / 建议改 / 提示三级', () => {
    expect(LEVEL_LABEL).toEqual({ must: '必改', should: '建议改', tip: '提示' })
  })
})
