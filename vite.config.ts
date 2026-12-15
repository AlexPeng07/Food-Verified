import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { handleVision } from './server/vision.mjs'
import { handleAsk } from './server/ask.mjs'
import { handleBarcode } from './server/barcode.mjs'
import { handleTip } from './server/tip.mjs'
import { handleAnalyze } from './server/analyze.mjs'
import { handleChat } from './server/chat.mjs'
import { handleInterpret } from './server/interpret.mjs'
import { handleIngredient } from './server/ingredient.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))

type ApiHandler = (req: unknown, res: unknown, env: Record<string, string>) => unknown

/** 本地 dev / preview 共用 /api 代理：密钥从 .env.local 读取，不进浏览器包 */
function apiProxy(env: Record<string, string>): Plugin {
  const routes: [string, ApiHandler][] = [
    ['/api/vision', handleVision],
    ['/api/ask', handleAsk],
    ['/api/barcode', handleBarcode],
    ['/api/tip', handleTip],
    ['/api/analyze', handleAnalyze],
    ['/api/chat', handleChat],
    ['/api/interpret', handleInterpret],
    ['/api/ingredient', handleIngredient],
  ]
  const middleware = (handler: ApiHandler) => (req: unknown, res: unknown) => {
    void handler(req, res, env)
  }
  return {
    name: 'food-verified-api-proxy',
    configureServer(server) {
      for (const [path, handler] of routes) server.middlewares.use(path, middleware(handler))
    },
    configurePreviewServer(server) {
      for (const [path, handler] of routes) server.middlewares.use(path, middleware(handler))
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '')
  return {
    plugins: [react(), apiProxy(env)],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: {
      target: 'es2020',
      chunkSizeWarningLimit: 1200,
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
    },
  }
})
