import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { readOrigin } from './server/origins.js'

export default defineConfig(({ mode, command }) => {
  const pages = mode === 'pages'
  const { PORT = '3000' } = process.env
  const env = loadEnv(mode, process.cwd(), ['LEKHA_ORIGIN', 'LEADDESK_ORIGIN'])
  const lekha = readOrigin(env, 'LEKHA_ORIGIN')
  const api = command === 'serve' ? '' : readOrigin(env, 'LEADDESK_ORIGIN')
  const enquiryUrl = api + '/api/enquiries'

  return {
    root: pages ? 'site' : 'client',
    define: {
      'import.meta.env.LEKHA_ORIGIN': JSON.stringify(lekha),
      'import.meta.env.ENQUIRY_URL': JSON.stringify(enquiryUrl),
    },
    plugins: [
      react(),
      pages && {
        name: 'lekha-headers',
        generateBundle() {
          // Cloudflare must allow the exact URL the form posts to.
          const template = readFileSync('site/_headers', 'utf8')
          const source = template.replace('%ENQUIRY_URL%', enquiryUrl)
          this.emitFile({ type: 'asset', fileName: '_headers', source })
        },
      },
    ],
    server: {
      proxy: { '/api': { target: 'http://127.0.0.1:' + PORT, changeOrigin: false } },
      fs: { allow: ['site', 'client', 'shared', 'node_modules'] },
    },
    build: { outDir: pages ? '../dist/pages' : '../dist/client', emptyOutDir: true },
  }
})
