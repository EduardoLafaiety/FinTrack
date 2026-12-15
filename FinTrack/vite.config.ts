import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? './' : '/',
  define: { __PAGES__: mode === 'pages' },
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3001' },
  },
  build: {
    outDir: mode === 'pages' ? 'dist/pages' : 'dist/client',
    rollupOptions: {
      output: {
        manualChunks(file) {
          if (file.includes('/three/build/'))
            return file.includes('three.core') ? 'three-core' : 'three-webgl'
        },
      },
    },
  },
}))
