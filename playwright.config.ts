import { defineConfig } from '@playwright/test'
// Schermtests tegen de echte productiebuild, met een nagebootste Supabase.
export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: true, workers: process.env.CI ? 2 : 6, timeout: 30_000,
  use: {
    baseURL: 'http://localhost:4173', channel: process.env.CI ? 'chromium' : 'chrome', // 'chromium' is de volledige browser; de kale versie kent geen meldingen
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'nl-NL',
  },
  webServer: {
    command: 'npx vite build --outDir dist-test && npx vite preview --outDir dist-test --port 4173 --strictPort',
    url: 'http://localhost:4173/',
    env: { VITE_SUPABASE_URL: 'https://test.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' },
  },
})
