import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    root: './',
    globals: true,
    environment: 'node',
    include: ['test/unit/**/*.spec.ts', 'test/integration/**/*.spec.ts'],
    globalSetup: ['test/queue-isolation.setup.ts'],
    setupFiles: ['test/setup.ts'],
    testTimeout: 10000,
    hookTimeout: 10000,
    // Milestone 15 Part D hardening finding: every integration spec opens
    // several real connections (schema-owner, `app_admin`, `app_user`) to
    // the shared PostgreSQL/Redis/SMTP dev infrastructure. Vitest's default
    // pool size equals the host's CPU count — on a many-core machine that
    // oversubscribes those real external services enough to make otherwise
    // reliable tests occasionally miss the 10s timeout under full parallel
    // load. Capping it is strictly a reliability fix: it changes how many
    // files run at once, never what any test asserts.
    poolOptions: {
      forks: {
        minForks: 1,
        maxForks: 2,
      },
    },
  },
  plugins: [swc.vite()],
});
