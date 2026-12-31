import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['tests/db/**/*.test.ts', 'tests/push/**/*.test.ts', 'src/**/*.test.ts'], testTimeout: 30_000 } })
