import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// GitHub Pages 배포 경로. QR 인쇄 후에는 바꾸지 않는다 (CLAUDE.md 7장)
export default defineConfig({
  base: '/olive-tasting/',
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
})
