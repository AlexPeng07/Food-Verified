/**
 * 对外展示固定文案 —— 参考平台定位：正向说明数据依据与用途，不自我否定。
 */
export const COPY = {
  userDisclaimer: '本工具依据公开标准文本比对包装标示值，供日常选购与标签自查参考。',
  merchantDisclaimer: '本报告依据你提供的标签信息与公开标准文本生成，供标签自查与改版参考。',
  publicDisclaimer: '本页为企业自查公示，展示商家填写的标签信息与同源规则比对结果。',
  merchantSelf: '店名、地址、SC 编号由商家自行填写。',
  demoNote: '合成示例数据，用于标签结构对照。',
  aiNoResult: '档案里没有这条记录。你可以拍包装让我核验，或者直接核对包装原文。',
  recognizeFail: '可以重拍更清晰的照片，或展开手动填写。',
  noArchive: '这件商品还没有复核档案。',
  localOnly: '你的草稿、笔记与历史保存在个人空间，可随时导出备份。',
  manualMode: '手动录入模式',
  offline: '网络不可用，显示的是上次内容',
  qrDamaged: '这个码校验未通过，请以包装信息为准',
  qrNoData: '这个二维码里没有可识别的商品信息。可以手动录入标签信息继续核验。',
  noClaims: '这件商品未标示含量声称',
  packFirst: '以包装实物为准',
} as const

export function dataSourceLine(date: string, version: string, source: string): string {
  return `判定基准日 ${date} · 规则版本 ${version} · 数据来源 ${source}`
}

/** 全站禁用词（15 §7、§十三）：出现即返工 */
export const FORBIDDEN_WORDS = ['合格', '达标', '认证', '安全', '不安全', '健康', '不健康', '放心吃', '已核验', '推荐购买', '最优']
