import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

/** 產生 sw.js，列出所有建置產物，讓平板離線時也能開啟。 */
function offline(): Plugin {
  return {
    name: 'loomdraft-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files = [
          './',
          ...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map')),
          ...readdirSync('public'),
        ]
        const hash = createHash('sha256')
        for (const f of Object.keys(bundle).sort()) {
          const item = bundle[f]
          hash.update(f).update(item.type === 'chunk' ? item.code : item.source)
        }
        for (const f of readdirSync('public')) hash.update(readFileSync(`public/${f}`))
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: readFileSync('src/pwa/sw.js', 'utf8')
            .replace('__VERSION__', hash.digest('hex').slice(0, 12))
            .replace('__FILES__', JSON.stringify([...new Set(files)])),
        })
      },
    },
  }
}

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages 部署在 /LoomDraft/ 之下；預覽時路徑必須與建置結果相同。
  base: command === 'build' || isPreview ? '/LoomDraft/' : '/',
  plugins: [react(), offline()],
  define: { __APP_VERSION__: JSON.stringify(version) },
}))
