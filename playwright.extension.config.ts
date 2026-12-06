import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  // One persistent browser profile per worker keeps the MV3 service worker
  // and the mocked Ollama backend deterministic.
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:8891',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node tests/e2e/server.mjs',
      url: 'http://127.0.0.1:8891/fields.html',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'node tests/e2e/ollama-mock.mjs',
      url: 'http://127.0.0.1:11435/api/version',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
