import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    target: 'es2022',
    outDir: 'client',
    emptyOutDir: false,
    sourcemap: true,
    minify: 'esbuild',
    lib: {
      entry: resolve(import.meta.dirname, 'src/client/main.tsx'),
      formats: ['es'],
      fileName: () => 'react-app.js',
    },
    rollupOptions: {
      output: {
        chunkFileNames: 'react-assets/[name]-[hash].js',
        assetFileNames: 'react-assets/[name]-[hash][extname]',
      },
    },
  },
})