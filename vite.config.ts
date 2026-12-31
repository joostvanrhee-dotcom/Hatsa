import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const csp = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "font-src 'self'",
  "img-src 'self' blob: data: https://*.supabase.co https://tile.openstreetmap.org", "connect-src 'self' https://*.supabase.co",
  "worker-src 'self'", "manifest-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ')

// Eigen adres (Cloudflare): '/'. GitHub Pages zet HATSA_BASE op '/Hatsa/'.
const base = process.env.HATSA_BASE ?? '/'

export default defineConfig({
  base,
  build: { assetsInlineLimit: 0 }, // de CSP staat geen ingesloten lettertypen toe
  plugins: [
    react(),
    {
      name: 'csp', apply: 'build',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }],
    },
    VitePWA({
      registerType: 'prompt', // nooit ongevraagd herladen tijdens een training
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon-32.png', 'icon.svg'],
      workbox: { importScripts: ['push-sw.js'], globPatterns: ['**/*.{js,css,html,woff2}'], globIgnores: ['push-sw.js'], navigateFallback: `${base}index.html`, cleanupOutdatedCaches: true },
      manifest: {
        id: base, name: 'Hatsa!', short_name: 'Hatsa!', lang: 'nl',
        description: 'Trainingen loggen en vooruitgang zien.',
        start_url: base, scope: base, display: 'standalone', orientation: 'portrait',
        theme_color: '#F4F6F9', background_color: '#F4F6F9',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
