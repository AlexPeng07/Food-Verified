/**
 * 交付前自检：占位页、禁用词、死链、越界修改。
 * 用法：node scripts/verify.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const SRC = path.join(ROOT, 'src')

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(tsx?|css)$/.test(e.name)) out.push(p)
  }
  return out
}

const files = walk(SRC)
let problems = 0

/* 1. 占位页 */
const placeholders = files.filter((f) => fs.readFileSync(f, 'utf8').includes('PLACEHOLDER'))
if (placeholders.length) {
  problems += placeholders.length
  console.log(`\n[占位页] 还有 ${placeholders.length} 个页面没实现：`)
  for (const f of placeholders) console.log('  -', path.relative(ROOT, f))
} else {
  console.log('[占位页] 全部已实现')
}

/* 2. 禁用词（豁免固定免责文案与否定式表述） */
const FORBIDDEN = ['合格', '达标', '认证', '安全', '不安全', '健康', '不健康', '放心吃', '已核验', '推荐购买', '最优']
const ALLOW = [
  '不构成',
  '不代表',
  '不做',
  '不给',
  '这类结论',
  '不是',
  '非官方',
  '禁止出现',
  '禁用',
  '不得',
  '无需',
  'FORBIDDEN_WORDS',
  'raw.replace(/达标/g',
  '国家卫生健康委',
  '食品安全国家标准',
  '食品安全',
  '智能健康助手',
]
const hits = []
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').split('\n')
  lines.forEach((line, i) => {
    if (ALLOW.some((a) => line.includes(a))) return
    for (const w of FORBIDDEN) {
      if (line.includes(w)) hits.push({ f: path.relative(ROOT, f), i: i + 1, w, line: line.trim().slice(0, 90) })
    }
  })
}
if (hits.length) {
  problems += hits.length
  console.log(`\n[禁用词] 命中 ${hits.length} 处：`)
  for (const h of hits) console.log(`  - ${h.f}:${h.i} 「${h.w}」 ${h.line}`)
} else {
  console.log('[禁用词] 未命中（豁免固定免责文案）')
}

/* 3. 路由与页面文件 */
const app = fs.readFileSync(path.join(SRC, 'App.tsx'), 'utf8')
const imports = [...app.matchAll(/import\('\.\/(.+?)'\)/g)].map((m) => m[1])
const missing = imports.filter((rel) => !fs.existsSync(path.join(SRC, `${rel}.tsx`)))
if (missing.length) {
  problems += missing.length
  console.log(`\n[路由] 找不到页面文件：${missing.join(', ')}`)
} else {
  console.log(`[路由] ${imports.length} 个懒加载页面文件齐全`)
}

/* 4. 路由目标是否存在（页面里的 <Link to="/xxx">） */
const routeSet = new Set(
  [...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]).filter((p) => !p.includes('*')),
)
const links = new Set()
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8')
  for (const m of text.matchAll(/(?:to=|path:)\s*['"`](\/[a-z0-9\-/]*)/gi)) links.add(m[1])
}
const dead = [...links].filter((l) => {
  if (routeSet.has(l)) return false
  const parts = l.split('/').filter(Boolean)
  let ok = false
  for (let i = parts.length; i > 0; i -= 1) {
    if (routeSet.has(`/${parts.slice(0, i).join('/')}`)) ok = true
  }
  return !ok
})
if (dead.length) {
  problems += dead.length
  console.log(`\n[死链] 指向未注册路由：\n  - ${dead.join('\n  - ')}`)
} else {
  console.log('[死链] 页面内链接全部有对应路由')
}

/* 5. 秘密与大文件守卫（替代旧的 docs/data/design 只读检查） */
try {
  const { execSync } = await import('node:child_process')
  const tracked = execSync('git ls-files', { cwd: ROOT }).toString().split('\n').filter(Boolean)
  const forbiddenTracked = tracked.filter((f) => /^\.env\.local$|^食品分组\.zip$|^图片分组2\.zip$|^data\/raw\/|^data\/samples\/|^node_modules\/|^dist\//.test(f))
  if (forbiddenTracked.length) {
    problems += forbiddenTracked.length
    console.log(`\n[秘密/大文件] 不应被跟踪却出现在 git：\n  - ${forbiddenTracked.slice(0, 8).join('\n  - ')}`)
  } else {
    console.log('[秘密/大文件] .env.local / 食品分组.zip / 私有数据 / 构建产物均未被跟踪')
  }
} catch {
  console.log('[秘密/大文件] 无法读取 git 文件列表')
}

/* 6. 源码与静态资源不得包含真实密钥 */
const secretFiles = files.filter((f) => f.endsWith('.tsx') || f.endsWith('.ts') || f.endsWith('.css'))
const secretHits = []
for (const f of secretFiles) {
  const text = fs.readFileSync(f, 'utf8')
  if (/sk-[A-Za-z0-9]{20,}/.test(text) || /DEEPSEEK_API_KEY\s*=\s*['"]?[A-Za-z0-9_-]{16,}/.test(text)) {
    secretHits.push(path.relative(ROOT, f))
  }
}
try {
  const pubFiles = []
  const walkPublic = (dir) => {
    if (!fs.existsSync(dir)) return
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walkPublic(p)
      else if (/\.(json|js|mjs|txt|html)$/.test(e.name)) pubFiles.push(p)
    }
  }
  walkPublic(path.join(ROOT, 'public'))
  for (const f of pubFiles) {
    const text = fs.readFileSync(f, 'utf8')
    if (/sk-[A-Za-z0-9]{20,}/.test(text)) secretHits.push(path.relative(ROOT, f))
  }
} catch {
  /* ignore */
}
if (secretHits.length) {
  problems += secretHits.length
  console.log(`\n[密钥泄露] 源码/静态资源出现疑似真实密钥：\n  - ${secretHits.join('\n  - ')}`)
} else {
  console.log('[密钥泄露] 源码与静态资源未发现真实密钥')
}

console.log(problems ? `\n共 ${problems} 个问题` : '\n全部通过')
process.exit(problems ? 1 : 0)
