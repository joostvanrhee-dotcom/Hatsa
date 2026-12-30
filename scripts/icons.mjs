// Maakt alle PNG-iconen uit public/icon.svg. Draaien met: npm run icons
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
const svg = readFileSync('public/icon.svg')
for (const [name, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512], ['favicon-32', 32]])
  await sharp(svg, { density: 72 * (size / 100) * 2 }).resize(size, size).flatten({ background: '#1C3150' }).png().toFile(`public/${name}.png`)
