import { describe, expect, it } from 'vitest'
import { applyRecognizedToDraft, confidenceLevel, normalizeRecognized } from '../src/lib/vision'
import { newDraft } from '../src/lib/models'
import { __test__ } from '../server/vision.mjs'

describe('识别结果归一化（只当草稿，不信任模型输出）', () => {
  it('把非对象、错误类型、占位字符串全部收成 null / 空数组', () => {
    const out = normalizeRecognized({
      name: 'null',
      spec: 500,
      category: '   ',
      basisType: 'per_100g',
      servingSize: '10',
      servingUnit: 'GR',
      ingredientsText: null,
      claims: '无糖',
      nutrition: { sugar: 'abc', sodium: '-1', protein: '3.5', fat: 99999999 },
      confidence: { name: 2, spec: '0.8', claims: -1 },
      uncertain: ['配料表反光', 12, '配料表反光'],
    })
    expect(out.name).toBeNull()
    expect(out.spec).toBeNull()
    expect(out.category).toBeNull()
    expect(out.basisType).toBeNull()
    expect(out.servingSize).toBe(10)
    expect(out.servingUnit).toBeNull()
    expect(out.claims).toEqual([])
    expect(out.nutrition.sugar).toBeNull()
    expect(out.nutrition.sodium).toBeNull()
    expect(out.nutrition.protein).toBe(3.5)
    expect(out.nutrition.fat).toBeNull()
    expect(out.confidence.name).toBe(1)
    expect(out.confidence.spec).toBe(0.8)
    expect(out.confidence.claims).toBeUndefined()
    expect(out.uncertain).toEqual(['配料表反光'])
  })

  it('声称去重、截断，置信度夹在 0–1', () => {
    const out = normalizeRecognized({
      claims: [
        { text: '0 蔗糖', confidence: 0.92 },
        { text: '0 蔗糖', confidence: 0.5 },
        '无糖',
        { text: '' },
        { text: 'x'.repeat(100), confidence: 3 },
      ],
    })
    expect(out.claims.length).toBe(3)
    expect(out.claims[0]).toEqual({ text: '0 蔗糖', confidence: 0.92 })
    expect(out.claims[1].text).toBe('无糖')
    expect(out.claims[1].confidence).toBeNull()
    expect(out.claims[2].text.length).toBe(60)
    expect(out.claims[2].confidence).toBe(1)
  })
})

describe('识别结果写入草稿：只补空字段，不覆盖手填内容', () => {
  it('填入空字段、保留已有字段、不自动勾选确认', () => {
    const draft = newDraft('photo')
    draft.name = '我自己写的名字'
    draft.confirmed = true
    draft.nutrition.sugar = 1.5
    const rec = normalizeRecognized({
      name: '识别名字',
      spec: '500 mL',
      basisType: '100ml',
      ingredientsText: '水、白砂糖',
      claims: [{ text: '0 蔗糖', confidence: 0.9 }],
      nutrition: { sugar: 9.9, sodium: 8 },
      confidence: { name: 0.9, spec: 0.85, ingredientsText: 0.95, claims: 0.9, nutrition: 0.8 },
    })
    const next = applyRecognizedToDraft(draft, rec)
    expect(next.name).toBe('我自己写的名字')
    expect(next.spec).toBe('500 mL')
    expect(next.basis.type).toBe('100ml')
    expect(next.ingredientsText).toBe('水、白砂糖')
    expect(next.claims).toEqual([{ text: '0 蔗糖' }])
    expect(next.nutrition.sugar).toBe(1.5)
    expect(next.nutrition.sodium).toBe(8)
    expect(next.confirmed).toBe(false)
    expect(next.recognition?.confidence.spec).toBe(0.85)
    expect(next.recognition?.confidence.name).toBeUndefined()
    expect(next.recognition?.confidence['nut.sodium']).toBe(0.8)
    expect(next.recognition?.confidence['nut.sugar']).toBeUndefined()
  })

  it('置信度分档：0.9 / 0.7 为界，低值不丢弃', () => {
    expect(confidenceLevel(0.9)).toBe('high')
    expect(confidenceLevel(0.89)).toBe('mid')
    expect(confidenceLevel(0.7)).toBe('mid')
    expect(confidenceLevel(0.69)).toBe('low')
    expect(confidenceLevel(undefined)).toBeNull()
  })
})

describe('服务端 /api/vision 助手（不发起真实网络请求）', () => {
  it('未配置密钥或 provider=manual 时视为未配置', () => {
    expect(__test__.visionStatus({})).toEqual({ configured: false, provider: 'manual' })
    expect(__test__.visionStatus({ DEEPSEEK_API_KEY: 'k', VISION_PROVIDER: 'manual' })).toEqual({ configured: false, provider: 'manual' })
    expect(__test__.visionStatus({ DEEPSEEK_API_KEY: 'k', VISION_PROVIDER: 'deepseek' })).toEqual({ configured: true, provider: 'deepseek' })
  })

  it('只接受 1–3 张合法 data URL，拒绝重复槽位、非法槽位与超大请求', () => {
    const ok = __test__.validateImages({ images: [{ slot: 'front', dataUrl: 'data:image/jpeg;base64,AAAA' }] })
    expect(ok.error).toBeUndefined()
    expect(ok.images?.length).toBe(1)
    expect(__test__.validateImages({ images: [] }).error).toBe('image_count')
    expect(__test__.validateImages({ images: [{ slot: 'front', dataUrl: 'http://x/a.jpg' }] }).error).toBe('bad_image')
    expect(__test__.validateImages({ images: [{ slot: 'other', dataUrl: 'data:image/png;base64,AAAA' }] }).error).toBe('bad_slot')
    expect(
      __test__.validateImages({
        images: [
          { slot: 'front', dataUrl: 'data:image/png;base64,AAAA' },
          { slot: 'front', dataUrl: 'data:image/png;base64,AAAA' },
        ],
      }).error,
    ).toBe('bad_slot')
  })

  it('模型输出解析：容忍代码块与前后文字，数组/空内容判失败', () => {
    expect(__test__.parseModelContent('{"name":"测试"}')).toEqual({ name: '测试' })
    expect(__test__.parseModelContent('```json\n{"name":"测试"}\n```')).toEqual({ name: '测试' })
    expect(__test__.parseModelContent('结果如下：{"name":"测试"} 以上')).toEqual({ name: '测试' })
    expect(__test__.parseModelContent('[1,2]')).toBeNull()
    expect(__test__.parseModelContent('看不清')).toBeNull()
    expect(__test__.parseModelContent(null)).toBeNull()
  })

  it('提示词明确“只转录、看不清填 null、不判定声称、不输出低置信”', () => {
    const p = __test__.SYSTEM_PROMPT
    expect(p).toContain('只把图片中清晰可见的标签信息抄录成 JSON')
    expect(p).toContain('不判断任何声称是否成立')
    expect(p).toContain('直接填 null 或空数组')
    expect(p).toContain('不输出低于 0.9 的数值')
    expect(p).toContain('只输出 JSON')
  })
})
