/**
 * 校验社区上传档案与种子清单的一致性：
 *   - archive-products.json 45 条、字段、品类、声称规则、图片文件、图片体积
 *   - data/seed 下 JSON 与 manifest.files 一一对应
 * 用法：node scripts/verify-archive-data.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SEED = path.join(ROOT, 'data', 'seed')
const IMG = path.join(ROOT, 'public', 'archive')

let problems = 0
const bad = (msg) => {
  problems += 1
  console.log('  ✗', msg)
}

const archive = JSON.parse(fs.readFileSync(path.join(SEED, 'archive-products.json'), 'utf8'))
const manifest = JSON.parse(fs.readFileSync(path.join(SEED, 'manifest.json'), 'utf8'))
const categories = new Set(JSON.parse(fs.readFileSync(path.join(SEED, 'food-categories.json'), 'utf8')).items.map((x) => x.name))
const claimIds = new Set(JSON.parse(fs.readFileSync(path.join(SEED, 'claims.json'), 'utf8')).claims.map((c) => c.id))
const allergenIds = new Set(JSON.parse(fs.readFileSync(path.join(SEED, 'allergens.json'), 'utf8')).classes.map((c) => c.id))

console.log('[档案数量]')
if (archive.count !== 45 || archive.products.length !== 45) bad(`count=${archive.count}, products=${archive.products.length}，期望 45`)
else console.log('  45 条')

const ids = new Set()
const nos = new Set()
let totalImg = 0
let imgCount = 0
const claimsFound = []
for (const p of archive.products) {
  if (ids.has(p.id)) bad(`重复 id：${p.id}`)
  ids.add(p.id)
  if (nos.has(p.no)) bad(`重复 no：${p.no}`)
  nos.add(p.no)
  if (!/^arch-\d{2}$/.test(p.id)) bad(`${p.id} 命名不符合 arch-NN`)
  if (!categories.has(p.category)) bad(`${p.id} 品类不在 food-categories：${p.category}`)
  if (p.source !== 'provided' || p.synthetic !== false || p.reviewed !== false) bad(`${p.id} source/synthetic/reviewed 不正确`)
  if (p.uploaderName !== '我爱吃吃') bad(`${p.id} uploaderName 期望为我爱吃吃`)
  if (!p.name || !p.ingredientsText) bad(`${p.id} 缺少 name 或 ingredientsText`)
  if (!['100g', '100ml', 'serving'].includes(p.basis?.type)) bad(`${p.id} basis 不合法`)
  if (p.basis?.type === 'serving' && !(p.basis.servingSize > 0)) bad(`${p.id} 每份基准缺 servingSize`)
  for (const c of p.claims || []) {
    if (!claimIds.has(c.id)) bad(`${p.id} 声称规则不存在：${c.id}`)
    claimsFound.push(`${p.id}:${c.id}:${c.text}`)
  }
  for (const a of p.allergens || []) if (!allergenIds.has(a)) bad(`${p.id} 致敏 id 不合法：${a}`)
  for (const key of ['front', 'back']) {
    const f = p.images?.[key]
    if (!f) {
      bad(`${p.id} 缺图片字段 ${key}`)
      continue
    }
    const fp = path.join(IMG, f)
    if (!fs.existsSync(fp)) bad(`${p.id} 图片不存在：${f}`)
    else {
      const sz = fs.statSync(fp).size
      totalImg += sz
      imgCount += 1
      if (sz > 900 * 1024) bad(`${f} 体积过大：${Math.round(sz / 1024)} KB > 900 KB`)
    }
  }
  if (!Array.isArray(p.nutritionTables) || p.nutritionTables.length === 0) {
    if (!String(p.note || '').includes('未见完整营养成分表')) bad(`${p.id} 无营养表但 note 未说明`)
  }
  // 不允许把未标示项补成 0：仅提示，不自动判错（合法 0 值存在），但检查无 undefined/null 键值写入
  for (const [k, v] of Object.entries(p.nutrition || {})) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) bad(`${p.id} 营养值非法：${k}=${v}`)
  }
}

console.log('[图片]')
console.log(`  ${imgCount} 张，总量 ${(totalImg / 1024 / 1024).toFixed(2)} MB（目标 ≤ 12 MB）`)
if (imgCount !== 90) bad(`图片数量 ${imgCount}，期望 90`)
if (totalImg > 12 * 1024 * 1024) bad('图片总量超过 12 MB')

console.log('[声称提取]')
console.log(`  ${claimsFound.length} 条：${claimsFound.join('；')}`)
if (claimsFound.length !== 4) bad(`自动提取声称 ${claimsFound.length} 条，期望 4 条`)

console.log('[manifest 一致性]')
const actualFiles = fs
  .readdirSync(SEED)
  .filter((f) => f.endsWith('.json') && f !== 'manifest.json')
  .sort()
const listedFiles = (manifest.files || []).map((f) => f.file).sort()
for (const f of actualFiles) if (!listedFiles.includes(f)) bad(`manifest 漏登记：${f}`)
for (const f of listedFiles) if (!actualFiles.includes(f)) bad(`manifest 幽灵条目：${f}`)
if (manifest.counts?.archiveProducts !== 45) bad(`manifest.counts.archiveProducts=${manifest.counts?.archiveProducts}，期望 45`)
console.log(`  种子 JSON ${actualFiles.length + 1} 个（含 manifest）；数据文件 ${actualFiles.length} 个；manifest 登记 ${listedFiles.length} 个`)

if (problems) {
  console.log(`\n共 ${problems} 个问题`)
  process.exit(1)
}
console.log('\n社区上传档案校验通过')
