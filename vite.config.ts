import { defineConfig } from 'vite'
import { gdmpPlugin } from './server/vitePlugin.ts'

export default defineConfig({
  plugins: [gdmpPlugin()],
  base: process.env.GITHUB_PAGES === 'true' ? '/gravity-defied-web/' : '/',
  // Listen on the LAN so other devices can open the game from this launcher (Main > Sharing).
  server: {
    host: true,
    port: 3000,
  },
  preview: {
    host: true,
  },
})
