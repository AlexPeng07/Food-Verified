/**
 * 生成比赛提交用二维码海报（奶油纸 / 苔绿 / 小据视觉）。
 * 用法：node scripts/make-submission-qr.mjs [url] [output.png]
 * 默认指向公网示例公示页 /m?d=demo-1；仅依赖已有 qrcode 与 sharp（devDependency）。
 */
import fs from 'node:fs'
import path from 'node:path'
import QRCode from 'qrcode'
import sharp from 'sharp'

const url = process.argv[2] || 'https://37ppa85zi4ng15c96r6.traesite.cn/m?d=demo-1'
const out = path.resolve(process.argv[3] || path.join('submission', 'qr-poster.png'))
fs.mkdirSync(path.dirname(out), { recursive: true })

const qrDataUrl = await QRCode.toDataURL(url, {
  width: 680,
  margin: 2,
  errorCorrectionLevel: 'M',
  color: { dark: '#1F2420', light: '#FFFDF8' },
})
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const W = 1080
const H = 1440
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#F7F3EA"/>
  <g opacity="0.35" fill="none" stroke="#EBE2D0" stroke-width="2">
    ${Array.from({ length: 18 }, (_, i) => `<line x1="0" y1="${i * 84 + 20}" x2="${W}" y2="${i * 84 + 20}"/>`).join('')}
  </g>

  <rect x="64" y="64" width="952" height="1312" rx="44" fill="#FFFDF8" stroke="#1F2420" stroke-width="6"/>

  <rect x="112" y="112" width="316" height="56" rx="28" fill="#4F6B4A"/>
  <text x="270" y="149" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="26" font-weight="700" fill="#FFFDF8">食安有据 · Food-Verified</text>

  <text x="112" y="238" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="64" font-weight="700" fill="#1F2420">扫一下，</text>
  <text x="112" y="318" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="64" font-weight="700" fill="#1F2420">看商家的公示页</text>

  <text x="112" y="376" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="27" fill="#57534A">把包装上的一句话，拆成可以核对的条件。</text>

  <rect x="112" y="428" width="856" height="640" rx="34" fill="#FFFDF8" stroke="#1F2420" stroke-width="5"/>
  <image href="${qrDataUrl}" x="240" y="448" width="600" height="600" preserveAspectRatio="xMidYMid meet"/>

  <text x="540" y="1112" text-anchor="middle" font-family="Consolas, Menlo, monospace" font-size="22" fill="#57534A">${esc(url.replace(/^https?:\/\//, ''))}</text>

  <g transform="translate(112, 1150)">
    <rect x="0" y="0" width="408" height="94" rx="22" fill="#EFE3CB" stroke="#1F2420" stroke-width="3"/>
    <text x="204" y="56" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="25" font-weight="700" fill="#1F2420">示例数据 · 仅用于演示</text>

    <rect x="448" y="0" width="408" height="94" rx="22" fill="#E7EDE4" stroke="#1F2420" stroke-width="3"/>
    <text x="652" y="56" text-anchor="middle" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="25" font-weight="700" fill="#1F2420">扫码端用同一套规则重判</text>
  </g>

  <!-- 小据：奶油纸身体、墨线、嫩芽与腮红（无印章无渐变），放在标题右侧空白处不遮挡二维码 -->
  <g transform="translate(902, 292) scale(0.82)">
    <ellipse cx="0" cy="34" rx="86" ry="74" fill="#F7F3EA" stroke="#1F2420" stroke-width="6"/>
    <path d="M0 -38 C-6 -70 -26 -82 -44 -86 C-4 -92 16 -74 18 -40 Z" fill="#7A9A63" stroke="#1F2420" stroke-width="5"/>
    <path d="M16 -40 C22 -68 40 -78 58 -80 C24 -88 8 -72 6 -42 Z" fill="#7A9A63" stroke="#1F2420" stroke-width="5"/>
    <circle cx="-26" cy="28" r="7" fill="#1F2420"/>
    <circle cx="26" cy="28" r="7" fill="#1F2420"/>
    <path d="M-10 46 Q0 58 10 46" fill="none" stroke="#1F2420" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="-50" cy="48" rx="14" ry="8" fill="#A65A3A" opacity="0.55"/>
    <ellipse cx="50" cy="48" rx="14" ry="8" fill="#A65A3A" opacity="0.55"/>
    <path d="M-26 84 L-26 120 L26 120 L26 84" fill="none" stroke="#1F2420" stroke-width="5"/>
    <rect x="-4" y="86" width="8" height="34" rx="4" fill="#7A5230"/>
  </g>

  <text x="112" y="1328" font-family="Microsoft YaHei, PingFang SC, Noto Sans SC, sans-serif" font-size="20" fill="#8A8377">本工具仅比对包装标示值与公开标准文本，不构成检测、认证、医疗或法律意见。</text>
</svg>`

await sharp(Buffer.from(svg)).png().toFile(out)
console.log(JSON.stringify({ out, url, width: W, height: H }))
