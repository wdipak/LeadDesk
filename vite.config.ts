import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { PORT = '3000' } = loadEnv(mode, process.cwd(), 'PORT')
  return {
    root: 'client',
    plugins: [react(), tailwindcss()],
    server: {
      proxy: { '/api': { target: 'http://127.0.0.1:' + PORT, changeOrigin: false } },
      fs: { allow: ['client', 'shared', 'node_modules'] },
    },
    build: { outDir: '../dist/client', emptyOutDir: true },
  }
})
