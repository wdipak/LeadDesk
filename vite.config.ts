import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages'
  const { PORT = '3000' } = process.env
  return {
    root: pages ? 'site' : 'client',
    plugins: [react()],
    server: {
      proxy: { '/api': { target: 'http://127.0.0.1:' + PORT, changeOrigin: false } },
      fs: { allow: ['site', 'client', 'shared', 'node_modules'] },
    },
    build: { outDir: pages ? '../dist/pages' : '../dist/client', emptyOutDir: true },
  }
})
