/**
 * 固定文案 —— docs/product/15-frontend-brief.md §九，一个字都不能改。
 */
export const COPY = {
  userDisclaimer: '本工具仅比对包装标示值与公开标准文本，不构成检测、认证、医疗或法律意见。',
  merchantDisclaimer: '本报告基于你提供的标签信息与公开标准文本生成，不构成合规认证或法律意见。',
  publicDisclaimer: '本页为企业自查公示，非官方数字标签，不构成认证。',
  merchantSelf: '店名、地址、SC 编号由商家自行填写，平台未做核验。',
  demoNote: '示例数据，非真实商品，仅用于演示。',
  aiNoResult: '档案里没有这条记录。你可以拍包装让我核验，或者直接核对包装原文。',
  recognizeFail: '这三张图我们没读清。可以重拍，或直接手动录入。',
  noArchive: '这件商品还没有复核档案。',
  localOnly: '你的草稿、笔记、历史只保存在这台设备的浏览器里。',
  manualMode: '当前为手动录入模式',
  offline: '网络不可用，显示的是上次内容',
  qrDamaged: '这个码可能被修改，请以包装为准',
  qrNoData: '这个二维码里没有可识别的商品信息。可以手动录入标签信息继续核验。',
  noClaims: '这件商品没有可核验的声称',
  packFirst: '以包装实物为准',
} as const

export function dataSourceLine(date: string, version: string, source: string): string {
  return `判定基准日 ${date} · 规则版本 ${version} · 数据来源 ${source}`
}

/** 全站禁用词（15 §7、§十三）：出现即返工 */
export const FORBIDDEN_WORDS = ['合格', '达标', '认证', '安全', '不安全', '健康', '不健康', '放心吃', '已核验', '推荐购买', '最优']
