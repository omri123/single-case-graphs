/// <reference types="vitest/config" />
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { modulePreload: { polyfill: false }, assetsInlineLimit: 0 },
  test: { include: ['tests/*.test.ts'] },
});
