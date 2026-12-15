/**
 * 追加导入脚本：把 图片分组2.zip（15 组真实商品图 + 标签图 + JSON 转录）并入平台社区档案。
 * - 产出：public/archive/g31-food.jpg ... g45-food.jpg、g31-label.jpg ... g45-label.jpg
 * - 合并进 data/seed/archive-products.json（原 30 组 + 新增 15 组 = 45 组）
 * - 统一归属社区用户「我爱吃吃」，清理「用户提供 / 预先提供」等措辞
 * - sharp 仅此脚本使用；原始 zip 不入库
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'
import sharp from 'sharp'
import { buildArchiveSeed, extractAllergens, matchClaims } from './import-food-groups.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ZIP_PATH = path.join(ROOT, '图片分组2.zip')
const OUT_IMG_DIR = path.join(ROOT, 'public', 'archive')
const OUT_JSON = path.join(ROOT, 'data', 'seed', 'archive-products.json')
const CLAIMS_PATH = path.join(ROOT, 'data', 'seed', 'claims.json')

export const UPLOADER = '我爱吃吃'

/** 新增 15 组商品的品类（均来自 food-categories.json） */
export const GROUP2_CATEGORIES = {
  1: '糖果',
  2: '休闲食品',
  3: '休闲食品',
  4: '休闲食品',
  5: '休闲食品',
  6: '小吃、甜饼',
  7: '休闲食品',
  8: '小吃、甜饼',
  9: '糖果',
  10: '方便食品',
  11: '休闲食品',
  12: '休闲食品',
  13: '碳酸饮料',
  14: '休闲食品',
  15: '小吃、甜饼',
}

function cleanNote(note) {
  return String(note ?? '')
    .replace(/按用户提供的商品图与标签图转录/g, `由社区用户 ${UPLOADER} 上传的包装图与标签图转录`)
    .replace(/商品图与标签图由用户提供/g, `商品图与标签图由社区用户 ${UPLOADER} 上传`)
    .replace(/用户提供/g, '社区上传')
}

function makeNote(note, index) {
  const pieces = [cleanNote(note)]
  if (index > 0) {
    pieces.push(`本条为社区用户 ${UPLOADER} 上传的包装图与标签图，平台按图转录。`)
  } else {
    pieces.push(`由社区用户 ${UPLOADER} 上传的包装图与标签图转录，结论依据标签标示值与公开标准文本。`)
  }
  return pieces.filter(Boolean).join(' ')
}

async function processImage(buf, outFile, maxEdge, quality) {
  await sharp(buf)
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toFile(outFile)
}

async function main() {
  if (!fs.existsSync(ZIP_PATH)) {
    console.error(`找不到 ${ZIP_PATH}，请先把 图片分组2.zip 放到项目根目录`)
    process.exit(1)
  }
  const existing = fs.existsSync(OUT_JSON) ? JSON.parse(fs.readFileSync(OUT_JSON, 'utf8')) : { products: [] }
  const claimsRules = JSON.parse(fs.readFileSync(CLAIMS_PATH, 'utf8')).claims
  const zip = unzipSync(new Uint8Array(fs.readFileSync(ZIP_PATH)))
  fs.mkdirSync(OUT_IMG_DIR, { recursive: true })

  // 旧 30 组：统一归属与措辞（不改数值与结构）
  const baseProducts = (existing.products || [])
    .filter((p) => /^arch-(0[1-9]|[12]\d|30)$/.test(p.id))
    .map((p) => ({
      ...p,
      uploaderName: UPLOADER,
      note: makeNote(p.note, 1),
    }))

  const groups = new Map()
  for (const name of Object.keys(zip)) {
    const m = name.match(/^图片分组\/(\d+)-[^/]+\//)
    if (!m) continue
    const g = Number(m[1])
    if (!groups.has(g)) groups.set(g, {})
    groups.get(g)[name] = zip[name]
  }

  const added = []
  let totalBytes = 0
  for (const g of [...groups.keys()].sort((a, b) => a - b)) {
    const files = groups.get(g)
    const jsonName = Object.keys(files).find((n) => n.endsWith('.json'))
    if (!jsonName) {
      console.error(`组 ${g} 找不到 JSON，跳过`)
      continue
    }
    const raw = JSON.parse(strFromU8(files[jsonName]))
    const seed = buildArchiveSeed(g, raw, claimsRules)
    const num = 30 + g
    const nn = String(num).padStart(2, '0')
    const frontName = `g${nn}-food.jpg`
    const backName = `g${nn}-label.jpg`
    const foodEntry = Object.keys(files).find((n) => /\/食品图\.(jpg|jpeg|png)$/i.test(n))
    const labelEntry = Object.keys(files).find((n) => /\/配料表与营养成分表\.(jpg|jpeg|png)$/i.test(n))
    if (!foodEntry || !labelEntry) {
      console.error(`组 ${g} 缺少食品图或标签图，跳过`)
      continue
    }
    await processImage(Buffer.from(files[foodEntry]), path.join(OUT_IMG_DIR, frontName), 1200, 80)
    await processImage(Buffer.from(files[labelEntry]), path.join(OUT_IMG_DIR, backName), 2000, 78)
    totalBytes += fs.statSync(path.join(OUT_IMG_DIR, frontName)).size
    totalBytes += fs.statSync(path.join(OUT_IMG_DIR, backName)).size

    const labelNotes = String(raw['其他标签信息'] ?? '').trim()
    const product = {
      ...seed,
      id: `arch-${nn}`,
      no: `A-${nn}`,
      category: GROUP2_CATEGORIES[g] || seed.category,
      images: { front: frontName, back: backName },
      claims: matchClaims(String(raw['产品名'] ?? ''), labelNotes, claimsRules),
      allergens: extractAllergens(labelNotes),
      uploaderName: UPLOADER,
      note: makeNote(seed.note, 0),
    }
    added.push(product)
  }

  const products = [...baseProducts, ...added]
  const out = {
    updatedAt: '2026-12-15',
    source: `社区用户上传（${UPLOADER}）`,
    uploader: UPLOADER,
    sourceNote: `商品图与标签图由社区用户 ${UPLOADER} 上传；平台按图转录配料与营养表；图片与商标归原权利人所有`,
    count: products.length,
    products,
  }
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(out, null, 1)}\n`, 'utf8')
  const claimCount = products.reduce((n, p) => n + (p.claims || []).length, 0)
  console.log(`社区档案合并完成：共 ${products.length} 组（新增 ${added.length} 组）；新增图片 ${(totalBytes / 1024 / 1024).toFixed(2)} MB；声称 ${claimCount} 条`)
  for (const p of added) console.log(`  ${p.id} ${p.name} [${p.category}] claims=${JSON.stringify(p.claims)}`)
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
if (isMain) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
