import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: './',
    globals: true,
    environment: 'node',
    include: ['test/unit/**/*.spec.ts', 'test/integration/**/*.spec.ts'],
    setupFiles: ['test/setup.ts'],
    testTimeout: 10000,
    hookTimeout: 10000,
  },
  plugins: [swc.vite()],
});
