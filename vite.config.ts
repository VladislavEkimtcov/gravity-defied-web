import { defineConfig } from 'vite'
import { gdmpPlugin } from './server/vitePlugin.ts'

export default defineConfig({
  plugins: [gdmpPlugin()],
  base: process.env.GITHUB_PAGES === 'true' ? '/gravity-defied-web/' : '/',
  server: {
    port: 3000,
    fs: {
      allow: ['..'],
    },
  },
})
