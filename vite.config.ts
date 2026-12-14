import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { handleVision } from './server/vision.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))

/** 本地 dev / preview 共用 /api/vision 代理：密钥从 .env.local 读取，不进浏览器包 */
function visionProxy(env: Record<string, string>): Plugin {
  const middleware = (req: unknown, res: unknown) => {
    void handleVision(req, res, env)
  }
  return {
    name: 'food-verified-vision-proxy',
    configureServer(server) {
      server.middlewares.use('/api/vision', middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/vision', middleware)
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '')
  return {
    plugins: [react(), visionProxy(env)],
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
