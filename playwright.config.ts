import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const port = 4319;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 6,
  use: { baseURL, browserName: 'chromium', viewport: { width: 1440, height: 900 }, trace: 'off' },
  // Its own port and database, so a test run never touches the real one.
  webServer: {
    command: 'node node_modules/vite/bin/vite.js build packages/web --logLevel warn && node packages/server/src/main.ts',
    url: `${baseURL}/health`,
    env: { ORGSIGHT_PORT: String(port), ORGSIGHT_DB: join(tmpdir(), `orgsight-e2e-${process.pid}.db`) },
  },
});
