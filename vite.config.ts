import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { editorPlugin } from './server/editorApi.ts'
import { museumPlugin } from './server/museumPlugin.ts'
import { gdmpPlugin } from './server/vitePlugin.ts'

const repoDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [gdmpPlugin(), editorPlugin(repoDir), museumPlugin(repoDir)],
  base: process.env.GITHUB_PAGES === 'true' ? '/gravity-defied-web/' : '/',
  // Listen on the LAN so other devices can open the game from this launcher (Main > Sharing).
  server: {
    host: true,
    port: 3000,
  },
  preview: {
    host: true,
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        editor: fileURLToPath(new URL('editor.html', import.meta.url)),
      },
    },
  },
})
