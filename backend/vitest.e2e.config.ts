import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: './',
    globals: true,
    environment: 'node',
    include: ['test/e2e/**/*.e2e-spec.ts'],
    globalSetup: ['test/queue-isolation.setup.ts'],
    setupFiles: ['test/setup.ts', 'test/e2e-keycloak.setup.ts'],
    testTimeout: 20000,
    hookTimeout: 20000,
    // Same reliability cap as vitest.config.ts — see the comment there.
    poolOptions: {
      forks: {
        minForks: 1,
        maxForks: 2,
      },
    },
  },
  plugins: [swc.vite()],
});
