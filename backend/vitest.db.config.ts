import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

/** Tests of the database's own rules. They run only against `vendor_cert_test` and refuse any other database. */
export default defineConfig({
  test: {
    root: './',
    globals: true,
    environment: 'node',
    include: ['test/database/**/*.db-spec.ts'],
    setupFiles: ['test/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    poolOptions: { forks: { minForks: 1, maxForks: 2 } },
  },
  plugins: [swc.vite()],
});
