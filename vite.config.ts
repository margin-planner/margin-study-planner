import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Writes sw.js with the list of files the planner needs to open offline (not the landing page or its 3D scene). */
function serviceWorker(): Plugin {
  return {
    name: 'margin-service-worker', apply: 'build', enforce: 'post',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(f => /\.(js|css|woff2)$/.test(f) && !/(Landing|HeroScene)-|(latin-ext|cyrillic|vietnamese|symbols)/.test(f)).sort()
      const shell = ['./index.html', './manifest.webmanifest', './favicon.svg', './icons/icon-192.png', ...files.map(f => `./${f}`)]
      const template = readFileSync(new URL('./scripts/sw.js', import.meta.url), 'utf8')
      const version = createHash('sha256').update(shell.join() + template + readFileSync(new URL('./index.html', import.meta.url), 'utf8')).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(shell)) })
    },
  }
}

// base './' keeps every asset path relative, so the build works from any folder or host.
// Code is split by lazy-loaded page: charts only load on Analytics, Supabase only for people
// who sign in, and the landing page and its 3D scene load on their own.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), serviceWorker()],
  build: { target: 'es2022', cssCodeSplit: true, chunkSizeWarningLimit: 950,
    // Dozens of tiny files are slow on phones: keep the icons together, and the parts every planner page shares.
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'icons', test: /node_modules[\\/]lucide-react/ },
      { name: 'planner', test: /src[\\/](components[\\/](forms|TaskRow|AccountPanel|Welcome|Reminders|NowCard|ui[\\/]Modal)|lib[\\/](selectors|priority)|layouts|data[\\/]colors|pages[\\/]app[\\/]Overview)/ },
    ] } } },
  },
})
