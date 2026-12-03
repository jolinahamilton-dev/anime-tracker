// Build der Handy-Version (Web-App für GitHub Pages): dieselbe Oberfläche und dieselben Handler wie
// am PC. „electron" und die PC-Datenbankdatei werden durch Browser-Gegenstücke ersetzt.
import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import fs from 'fs'
import { createHash } from 'crypto'

// Content-Security-Policy (GitHub Pages kann keine Header setzen, das <meta> wirkt trotzdem): nur eigene
// Skripte (+ WebAssembly für SQLite), Netz nur zu AniList und Google Drive. Im Dev-Modus nicht aktiv.
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; " +
  "img-src 'self' data: blob: https://*.anilist.co https://img.anili.st; " +
  'connect-src \'self\' https://graphql.anilist.co https://www.googleapis.com https://oauth2.googleapis.com; ' +
  "worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'"

function cspPlugin(): Plugin {
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: html =>
      html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  }
}

// Der Start lädt sonst nacheinander: Einstieg → SQLite (wasm) → Oberfläche. Mit Vorab-Hinweisen in der
// Startseite laufen die Anfragen gleichzeitig.
function vorabLadenPlugin(): Plugin {
  return {
    name: 'vorab-laden',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (_, ctx) => Object.keys(ctx.bundle ?? {}).flatMap(d => {
        const href = '/anime-tracker/' + d
        const link = (attrs: Record<string, string | boolean>) => [{ tag: 'link', attrs: { ...attrs, href, crossorigin: true }, injectTo: 'head' as const }]
        if (/\/sql-wasm-[^/]*\.wasm$/.test(d)) return link({ rel: 'preload', as: 'fetch', type: 'application/wasm' })
        if (/\/main-[^/]*\.js$/.test(d)) return link({ rel: 'modulepreload' })
        if (/\/main-[^/]*\.css$/.test(d)) return link({ rel: 'preload', as: 'style' })
        return []
      }),
    },
  }
}

// Service Worker (public/sw.js): Version und Liste der gebauten Dateien hineinschreiben. So ändert sich sw.js
// mit jedem Build (→ Handy holt das Update), der Worker lädt den ganzen Build vorab und prüft, dass die
// Startseite dazu passt. public/ ist beim writeBundle schon ins Ausgabeverzeichnis kopiert.
function swBuildPlugin(): Plugin {
  const hash = (text: string) => createHash('sha256').update(text).digest('hex')
  return {
    name: 'sw-build',
    apply: 'build',
    writeBundle(options, bundle) {
      const html = bundle['index.html']
      if (!html || html.type !== 'asset') throw new Error('sw-build: index.html fehlt im Build')
      const index = hash(String(html.source))
      const dateien = Object.keys(bundle).filter(d => d !== 'index.html' && !d.endsWith('.map')).sort()
      const version = hash(index + dateien.join('\n')).slice(0, 12)
      const ziel = path.join(options.dir!, 'sw.js')
      const quelle = fs.readFileSync(ziel, 'utf8')
      const marker = /\/\*BUILD\*\/[\s\S]*?\/\*BUILD\*\//
      if (!marker.test(quelle)) throw new Error('sw-build: Marker /*BUILD*/ in sw.js fehlt')
      fs.writeFileSync(ziel, quelle.replace(marker, () => JSON.stringify({ version, index, dateien })))
    },
  }
}

export default defineConfig({
  root: path.resolve(__dirname, 'web'),
  base: '/anime-tracker/',
  publicDir: path.resolve(__dirname, 'public'),
  plugins: [react(), cspPlugin(), vorabLadenPlugin(), swBuildPlugin()],
  resolve: {
    alias: [
      { find: /^electron$/, replacement: path.resolve(__dirname, 'src/web/electron-shim.ts') },
      { find: /^(\.\.\/)+db\/database$/, replacement: path.resolve(__dirname, 'src/web/datenbank.ts') },
      { find: '@', replacement: path.resolve(__dirname, 'src/renderer') },
    ],
  },
  build: {
    outDir: path.resolve(__dirname, 'dist-web'),
    emptyOutDir: true,
  },
  server: { port: 5174 },
})
