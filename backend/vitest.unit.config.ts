import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/** The unit tests alone. Unlike `npm test`, this never touches the shared PostgreSQL or Redis. */
export default defineConfig({
  test: {
    root: './',
    globals: true,
    environment: 'node',
    include: ['test/unit/**/*.spec.ts'],
    setupFiles: ['test/setup.ts'],
  },
  plugins: [swc.vite()],
});
