import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

function legalReleaseGate() {
  let localBuild = false
  return {
    name: 'family-hub-legal-release-gate',
    apply: 'build',
    configResolved(config) {
      localBuild = config.mode === 'test' || config.mode === 'development'
    },
    buildStart() {
      if (localBuild) return
      for (const file of ['privacy/index.html', 'terms/index.html']) {
        const text = readFileSync(resolve('public', file), 'utf8')
        if (/DRAFT|OWNER DECISION REQUIRED|NOT FOR PUBLIC DEPLOYMENT/i.test(text)) {
          this.error(`Public release blocked by unfinished ${file}. Use --mode test for local validation.`)
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), legalReleaseGate()],
})
