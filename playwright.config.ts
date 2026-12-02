import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  webServer: [
    {
      command: 'npm run build && npm run preview -- --host localhost --port 5173 --strictPort',
      env: { SITE_BASE_PATH: '/', VITE_UNSPLASH_ACCESS_KEY: '' },
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npm run dev',
      cwd: 'server',
      env: { DATA_DIR: join(tmpdir(), `bonjour-survival-e2e-${randomUUID()}`) },
      url: 'https://localhost:8443/api/health',
      ignoreHTTPSErrors: true,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
  use: {
    baseURL: 'http://localhost:5173',
    ignoreHTTPSErrors: true,
  },
});
