import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // A plugin's pages aren't at the top of a website, so every path has to be relative.
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2023',
    rollupOptions: {
      input: { index: 'index.html', background: 'src/background.ts' },
      output: {
        // manifest.json has to know this one's name. The others can change.
        entryFileNames: ({ name }) =>
          name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
      },
    },
  },
})
