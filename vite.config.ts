import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base './' keeps every asset path relative, so the build works from any folder or host.
// Code is split by lazy-loaded page: charts only load on Analytics, the app shell only
// loads when you open the planner, and the landing page loads on its own.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: { target: 'es2020', cssCodeSplit: true, chunkSizeWarningLimit: 700 },
})
