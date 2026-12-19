import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(() => {
  const { PORT = '3000' } = process.env
  return {
    root: 'client',
    plugins: [react()],
    server: {
      proxy: { '/api': { target: 'http://127.0.0.1:' + PORT, changeOrigin: false } },
      fs: { allow: ['client', 'shared', 'node_modules'] },
    },
    build: { outDir: '../dist/client', emptyOutDir: true },
  }
})
