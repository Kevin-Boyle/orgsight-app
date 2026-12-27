import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const port = 4319;
const dir = join(tmpdir(), `orgsight-e2e-${process.pid}`);
const own = 4320;
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 6,
  use: { baseURL, browserName: 'chromium', viewport: { width: 1440, height: 900 }, trace: 'off' },
  // Its own port and database, so a test run never touches the real one.
  webServer: [{
    command: 'node node_modules/vite/bin/vite.js build packages/web --logLevel warn && node packages/server/src/db/cli.ts reset && node packages/server/src/main.ts',
    url: `${baseURL}/health`,
    env: { ORGSIGHT_PORT: String(port), ORGSIGHT_SECRETS: 'memory', ORGSIGHT_DB: join(dir, 'sample', 'orgsight.db') },
  }, {
    // An empty workspace, for the tests that write.
    command: 'node packages/server/src/main.ts',
    url: `http://127.0.0.1:${own}/health`,
    env: { ORGSIGHT_PORT: String(own), ORGSIGHT_SECRETS: 'memory', ORGSIGHT_DB: join(dir, 'own', 'orgsight.db') },
  }],
});
