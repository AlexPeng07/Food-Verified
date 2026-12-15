/**
 * 单进程 Node 服务器（零第三方依赖，Node 20 可用）：
 *   GET  *             → 托管 dist/ 静态资源与 SPA 回退
 *   GET  /api/vision   → 识别服务配置状态
 *   POST /api/vision   → DeepSeek 标签转录代理（密钥只在服务端）
 *   GET  /api/ask      → AI 答疑配置状态
 *   POST /api/ask      → DeepSeek 检索增强答疑（密钥只在服务端）
 *   GET  /api/barcode  → 条码查询（本地档案 + Open Food Facts 单条，ODbL）
 *   GET  /api/tip      → 悬浮小据提示配置状态
 *   POST /api/tip      → 按端与页面生成实时小据提示（DeepSeek，关闭思考）
 *   GET  /api/analyze  → 个性化分析 AI 解读配置状态
 *   POST /api/analyze  → 按身体参考与日记汇总生成实时解读与追问回答（DeepSeek，关闭思考）
 *   GET  /api/chat     → 小据悬浮助手自由对话配置状态
 *   POST /api/chat     → 小据多轮对话（食物数据 + 知识库 + 汇总数据，DeepSeek 关闭思考）
 *   GET  /api/interpret → 商品逐条解读配置状态
 *   POST /api/interpret → 按配料表与营养成分表生成逐条解读（无含量声称商品，DeepSeek 关闭思考）
 *   GET  /api/ingredient → 成分与作用解读配置状态
 *   POST /api/ingredient → 按配料表生成成分作用与商品整体解读（DeepSeek 关闭思考）
 *   GET  /api/health   → 健康检查
 * 启动：node server.mjs（本地可 node --env-file=.env.local server.mjs）
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleVision } from './server/vision.mjs'
import { handleAsk } from './server/ask.mjs'
import { handleBarcode } from './server/barcode.mjs'
import { handleTip } from './server/tip.mjs'
import { handleAnalyze } from './server/analyze.mjs'
import { handleChat } from './server/chat.mjs'
import { handleInterpret } from './server/interpret.mjs'
import { handleIngredient } from './server/ingredient.mjs'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
// 项目根运行（含 src / vite.config.ts）：托管 dist/；
// 部署布局（dist/ 内独立运行）：server.mjs 与构建后的 index.html 同目录，直接托管 ROOT
const selfContained = fs.existsSync(path.join(ROOT, 'index.html')) && !fs.existsSync(path.join(ROOT, 'vite.config.ts')) && !fs.existsSync(path.join(ROOT, 'src'))
const DIST = process.env.STATIC_DIR
  ? path.resolve(process.env.STATIC_DIR)
  : selfContained
    ? ROOT
    : path.join(ROOT, 'dist')
const HOST = process.env.HOST || '0.0.0.0'
const PORT = Number(process.env.PORT) || 8000

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

function resolveStatic(pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const rel = decoded.replace(/^\/+/, '')
  const target = path.resolve(DIST, rel)
  if (target !== DIST && !target.startsWith(DIST + path.sep)) return null
  return target
}

function serveFile(req, res, filePath) {
  let stat
  try {
    stat = fs.statSync(filePath)
  } catch {
    return false
  }
  if (!stat.isFile()) return false
  const ext = path.extname(filePath).toLowerCase()
  const cacheControl = filePath.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  })
  if (req.method === 'HEAD') {
    res.end()
    return true
  }
  fs.createReadStream(filePath).pipe(res)
  return true
}

const server = http.createServer((req, res) => {
  let url
  try {
    url = new URL(req.url || '/', 'http://localhost')
  } catch {
    res.writeHead(400)
    res.end('Bad Request')
    return
  }

  if (url.pathname === '/api/vision') {
    void handleVision(req, res, process.env)
    return
  }
  if (url.pathname === '/api/ask') {
    void handleAsk(req, res, process.env)
    return
  }
  if (url.pathname === '/api/barcode') {
    void handleBarcode(req, res, process.env)
    return
  }
  if (url.pathname === '/api/tip') {
    void handleTip(req, res, process.env)
    return
  }
  if (url.pathname === '/api/analyze') {
    void handleAnalyze(req, res, process.env)
    return
  }
  if (url.pathname === '/api/chat') {
    void handleChat(req, res, process.env)
    return
  }
  if (url.pathname === '/api/interpret') {
    void handleInterpret(req, res, process.env)
    return
  }
  if (url.pathname === '/api/ingredient') {
    void handleIngredient(req, res, process.env)
    return
  }
  if (url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true })
    return
  }
  if (url.pathname.startsWith('/api/')) {
    sendJson(res, 404, { ok: false, error: 'not_found' })
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    res.end('Method Not Allowed')
    return
  }

  const target = resolveStatic(url.pathname)
  if (!target) {
    res.writeHead(400)
    res.end('Bad Request')
    return
  }
  if (serveFile(req, res, target)) return

  const looksLikeAsset = url.pathname.startsWith('/assets/') || path.extname(url.pathname) !== ''
  if (!looksLikeAsset) {
    const indexFile = path.join(DIST, 'index.html')
    if (serveFile(req, res, indexFile)) return
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('前端尚未构建，请先运行 npm run build')
    return
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('Not Found')
})

server.on('error', (err) => {
  console.error('[server] listen failed:', err && err.message ? err.message : err)
  process.exit(1)
})

server.listen(PORT, HOST, () => {
  console.log(`[server] Food-Verified listening on http://${HOST}:${PORT}`)
})
