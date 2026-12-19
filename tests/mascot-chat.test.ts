import { describe, expect, it } from 'vitest'
import { CHAT_HISTORY_LIMIT, mergeVoiceTranscript, sanitizeChatMessages, stripChatCitations } from '../src/lib/chatService'

describe('sanitizeChatMessages：本机对话记录清洗', () => {
  it('过滤畸形记录并收窄来源、建议、入口与流式标记', () => {
    const raw = [
      null,
      { id: 'u1', role: 'user', text: '你好', at: 123 },
      {
        id: 'a1',
        role: 'assistant',
        text: '回答\n第二行',
        at: 'bad',
        source: 'ai',
        used: [1, 'x', 0, 2],
        sources: [
          { id: 's1', title: '来源', kind: 'claim', snippet: '摘要', ref: 'GB', to: '/claims' },
          { id: 2 },
        ],
        suggestions: ['追问', '', 3],
        actions: [
          { label: '看条款', to: '/claims' },
          { label: '坏链接', to: 'https://x' },
          null,
        ],
        streaming: true,
      },
      { id: 'a2', role: 'assistant', text: '旧消息', actions: 'oops', sources: 'oops', suggestions: {} },
      { id: 'bad', role: 'system', text: 'x' },
    ]
    const out = sanitizeChatMessages(raw)
    expect(out).toHaveLength(3)
    expect(out[0]).toMatchObject({ id: 'u1', role: 'user', text: '你好', at: 123 })
    expect(out[1].streaming).toBe(false)
    expect(out[1].used).toEqual([1, 2])
    expect(out[1].sources).toEqual([{ id: 's1', kind: 'claim', title: '来源', snippet: '摘要', ref: 'GB', to: '/claims' }])
    expect(out[1].suggestions).toEqual(['追问'])
    expect(out[1].actions).toEqual([{ label: '看条款', to: '/claims' }])
    expect(typeof out[1].at).toBe('number')
    expect(out[2].actions).toBeUndefined()
    expect(out[2].sources).toBeUndefined()
    expect(out[2].suggestions).toBeUndefined()
  })

  it('只保留最近 CHAT_HISTORY_LIMIT 条', () => {
    const raw = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, role: 'user', text: `第${i}条`, at: i }))
    const out = sanitizeChatMessages(raw)
    expect(out).toHaveLength(CHAT_HISTORY_LIMIT)
    expect(out[0].id).toBe('m10')
    expect(out[out.length - 1].id).toBe('m29')
  })
})

describe('mergeVoiceTranscript：语音结果拼接', () => {
  it('空输入直接使用识别结果，已有内容自动补空格', () => {
    expect(mergeVoiceTranscript('', '番茄的嘌呤是多少')).toBe('番茄的嘌呤是多少')
    expect(mergeVoiceTranscript('番茄的嘌呤', '是多少')).toBe('番茄的嘌呤 是多少')
    expect(mergeVoiceTranscript('番茄的嘌呤？', '那 GI 呢')).toBe('番茄的嘌呤？那 GI 呢')
  })

  it('识别为空时保留原输入，并限制在 500 字内', () => {
    expect(mergeVoiceTranscript('已有内容', '   ')).toBe('已有内容')
    expect(mergeVoiceTranscript('', '字'.repeat(600))).toHaveLength(500)
  })
})

describe('stripChatCitations：引用清理', () => {
  it('去掉引用标记同时保留换行与短列表', () => {
    expect(stripChatCitations('可以看配料表。[S1] 前三位是主要原料。\n\n- 第一项[S2]\n- 第二项')).toBe(
      '可以看配料表。 前三位是主要原料。\n\n- 第一项\n- 第二项',
    )
  })

  it('清理流式末尾残缺引用', () => {
    expect(stripChatCitations('番茄的嘌呤约 4 mg/100g。[S')).toBe('番茄的嘌呤约 4 mg/100g。')
  })
})
