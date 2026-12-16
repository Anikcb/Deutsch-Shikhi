import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

/**
 * End-to-end tests for the learner app.
 *
 * They run against the dev server with the gateway pointed at a closed port, so the app uses
 * the vocabulary and lessons bundled with it: no backend, Docker or database is needed, and the
 * tests see the same content every run. Each test starts with an empty localStorage, so
 * progress from one test never leaks into another.
 */
const port = Number(process.env['E2E_PORT'] ?? 4320);
const baseURL = process.env['BASE_URL'] ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  ...nxE2EPreset(__filename, { testDir: './src' }),
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  webServer: process.env['BASE_URL']
    ? undefined
    : {
        command: `npx nx serve learner --port ${port} --host 127.0.0.1`,
        url: baseURL,
        reuseExistingServer: !process.env['CI'],
        cwd: workspaceRoot,
        timeout: 180_000,
        env: {
          NX_DAEMON: 'false',
          // Closed port: every /api call fails fast and the app falls back to bundled data.
          services__gateway__http__0: 'http://127.0.0.1:9',
        },
      },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'phone',
      use: { ...devices['Pixel 7'] },
      // Phones get the layout tests only; the flows are the same code.
      grep: /@mobile/,
    },
  ],
});
