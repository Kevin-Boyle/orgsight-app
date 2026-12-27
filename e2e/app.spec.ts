import { networkInterfaces } from 'node:os';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const SP = '/teams/kestrel-logistics-storage-platform';
const SCREENS = [
  ['home', '/', 'Your accounts'], ['account', '/accounts/kestrel-logistics', 'Kestrel Logistics'], ['team', SP, 'Storage Platform'], ['person', '/people/priya-raman', 'Priya Raman'],
  ['accounts', '/accounts', 'Accounts'], ['teams', '/teams', 'Teams'], ['people', '/people', 'People'], ['settings', '/settings', 'Settings'], ['changes', '/changes', 'Changes'], ['brief-team', `${SP}/brief`, 'Storage Platform'], ['brief-account', '/accounts/kestrel-logistics/brief', 'Kestrel Logistics'], ['welcome', '/welcome', 'Welcome to Orgsight'],
  ['team-sparse', '/teams/kestrel-logistics-mobile', 'Mobile'], ['account-ungrouped', '/accounts/tessel-energy', 'Tessel Energy'],
] as const;

for (const [name, path, heading] of SCREENS) {
  test(`${name}: renders, passes axe, fits a phone`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    const outside: string[] = [];
    page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1:4319') && !r.url().startsWith('data:')) outside.push(r.url()); });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByText('Cap $50')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
      await page.screenshot({ path: `e2e/screenshots/${name}-${width}.png`, fullPage: true });
    }
    expect(errors).toEqual([]);
    expect(outside).toEqual([]);
  });
}

test('selecting a priority changes the evidence', async ({ page }) => {
  await page.goto(SP);
  const evidence = page.getByRole('region', { name: /^Evidence for/ });
  await expect(evidence).toContainText('retire the legacy cluster by mid-2027');
  await page.getByRole('button', { name: /Cut storage cost/ }).click();
  await expect(evidence).toContainText('thirty percent drop');
  await page.getByRole('button', { name: /Fewer replication incidents/ }).click();
  await expect(evidence).toContainText('3 quotes found in saved pages');
});

test('one click on a marker shows the source', async ({ page }) => {
  await page.goto(SP);
  await page.getByRole('button', { name: /Show the source for Durability/ }).click();
  await expect(page.getByRole('dialog')).toContainText('failure drills against our replication layer');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('links join the four screens', async ({ page }) => {
  const h1 = (name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'Kestrel Logistics' }).click(); await h1('Kestrel Logistics');
  await page.getByRole('button', { name: 'Team list' }).click();
  await page.getByRole('link', { name: 'Storage Platform' }).click(); await h1('Storage Platform');
  await page.getByRole('link', { name: 'Priya Raman' }).first().click(); await h1('Priya Raman');
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Storage Platform' }).click(); await h1('Storage Platform');
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Kestrel Logistics' }).click(); await h1('Kestrel Logistics');
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Accounts' }).click(); await h1('Accounts');
});

test('a team brief is one page as a PDF, and downloads as Markdown', async ({ page }) => {
  await page.goto(SP);
  await page.getByRole('link', { name: 'Export brief' }).click();
  await expect(page.getByRole('region', { name: 'Where you stand' })).toBeVisible();
  for (const format of ['Letter', 'A4'] as const) {
    const pdf = (await page.pdf({ format, preferCSSPageSize: false })).toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  }
  await page.emulateMedia({ media: 'print' });
  await page.screenshot({ path: 'e2e/screenshots/brief-print.png', fullPage: true });
  await page.emulateMedia({ media: 'screen' });
  await page.getByLabel(/Include where I stand/).uncheck();
  await expect(page.getByRole('region', { name: 'Where you stand' })).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Markdown' }).click()]);
  expect(file.suggestedFilename()).toBe('storage-platform-brief-2026-12-26.md');
});

test('changes are filtered, and the filter is in the address', async ({ page }) => {
  await page.goto('/changes');
  const items = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Remove/ }) });
  await expect(items).toHaveCount(8);
  await page.getByLabel('Type:').selectOption('departure');
  await expect(items).toHaveCount(2);
  await page.getByLabel('Account:').selectOption({ label: 'Kestrel Logistics' });
  await expect(items).toHaveCount(1);
  await page.reload();
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(items).toHaveCount(8);
  await page.getByLabel('When:').selectOption('7');
  await expect(items).toHaveCount(2);
});

test('the account timeline groups changes by month', async ({ page }) => {
  await page.goto('/accounts/kestrel-logistics');
  await page.getByRole('button', { name: 'Timeline' }).click();
  await expect(page.getByRole('region', { name: 'December 2026' })).toContainText('Wei Zhang left Storage Platform at Kestrel');
  await expect(page.getByRole('region', { name: 'November 2026' })).toContainText('FoundationDB');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: 'e2e/screenshots/timeline-1440.png', fullPage: true });
});

test('loading, error and retry states', async ({ page }) => {
  let fail = true;
  await page.route('**/api/v1/home', async (r) => { await new Promise((ok) => setTimeout(ok, 400)); return fail ? r.fulfill({ status: 500, json: { error: 'The database is busy.' } }) : r.continue(); });
  await page.goto('/');
  await expect(page.getByText('Loading', { exact: true })).toBeAttached();
  await expect(page.getByRole('alert')).toContainText('The database is busy.', { timeout: 10_000 });
  fail = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: 'Your accounts' })).toBeVisible();
});

test('a control that is not built yet says so', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Paste a profile' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'milestone 2' })).toBeVisible();
});

test('other addresses of this computer are not answered', async ({ request }) => {
  const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  test.skip(!lan, 'No network');
  await expect(request.get(`http://${lan}:4319/health`, { timeout: 3000 })).rejects.toThrow();
});
