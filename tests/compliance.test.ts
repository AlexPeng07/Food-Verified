import { describe, expect, it } from 'vitest'
import { COPY, dataSourceLine } from '../src/lib/copy'
import { OUTCOME_LABEL } from '../src/components/Icons'
import { LEVEL_LABEL } from '../src/lib/selfcheck'

/**
 * 合规回归：固定文案与四态用词逐字锁定（15 §七 / §九）。
 * 这两组文案一旦被改写，就属于返工项，必须有测试挡住。
 */
describe('对外固定文案（正向参考平台口径）', () => {
  it('三条平台说明与商家自述锁定为正向表述', () => {
    expect(COPY.userDisclaimer).toBe('本工具依据公开标准文本比对包装标示值，供日常选购与标签自查参考。')
    expect(COPY.merchantDisclaimer).toBe('本报告依据你提供的标签信息与公开标准文本生成，供标签自查与改版参考。')
    expect(COPY.publicDisclaimer).toBe('本页为企业自查公示，展示商家填写的标签信息与同源规则比对结果。')
    expect(COPY.merchantSelf).toBe('店名、地址、SC 编号由商家自行填写。')
  })

  it('示例、识别失败、无结果、无档案文案一字不改', () => {
    expect(COPY.demoNote).toBe('合成示例数据，用于标签结构对照。')
    expect(COPY.recognizeFail).toBe('可以重拍更清晰的照片，或展开手动填写。')
    expect(COPY.aiNoResult).toBe('档案里没有这条记录。你可以拍包装让我核验，或者直接核对包装原文。')
    expect(COPY.noArchive).toBe('这件商品还没有复核档案。')
  })

  it('对外文案不含自我否定或免责式措辞', () => {
    const text = [COPY.userDisclaimer, COPY.merchantDisclaimer, COPY.publicDisclaimer, COPY.merchantSelf, COPY.demoNote].join('')
    for (const w of ['不构成', '仅供参考', '非官方', '未做核验', '未做检测', '不是真实']) {
      expect(text.includes(w)).toBe(false)
    }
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
