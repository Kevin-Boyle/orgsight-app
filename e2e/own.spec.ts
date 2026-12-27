import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// One story in one empty workspace, so these run in order.
test.describe.configure({ mode: 'serial' });
test.use({ baseURL: 'http://127.0.0.1:4320' });

const h1 = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
const dialog = (page: Page) => page.getByRole('dialog');
const undo = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });
async function look(page: Page, name: string) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
    await page.screenshot({ path: `e2e/screenshots/${name}-${width}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}
let errors: string[];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) errors.push(m.text()); }); });
test.afterEach(() => expect(errors).toEqual([]));

test('the first run opens Welcome, and leads to a first account', async ({ page }) => {
  await page.goto('/');
  await h1(page, 'Welcome to Orgsight');
  await page.getByRole('button', { name: 'Add my first account' }).click();
  await expect(dialog(page)).toContainText('Add an account');
  await look(page, 'form-account');
  await page.getByLabel('Name', { exact: true }).fill('Larkfield Foods');
  await page.getByLabel('Website').fill('https://www.larkfield.example/about');
  await page.getByLabel('Headquarters').fill('Austin, TX');
  await page.keyboard.press('Enter');
  await h1(page, 'Larkfield Foods');
  await expect(page.getByText('larkfield.example', { exact: true })).toBeVisible();
});

test('a team is filled in by hand, and any edit can be undone', async ({ page }) => {
  await page.goto('/accounts');
  await page.getByRole('link', { name: 'Larkfield Foods' }).click();
  await page.getByRole('button', { name: 'Add a team' }).first().click();
  await page.getByLabel('Team name').fill('Ordering');
  await page.getByLabel('Group it sits in').fill('Platform');
  await page.getByLabel('What they work on').fill('Takes and tracks orders.');
  await dialog(page).getByRole('button', { name: 'Add team' }).click();
  await h1(page, 'Ordering');
  await page.getByRole('button', { name: 'Add a person' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Nadia Orlow');
  await page.getByLabel('Title').fill('Engineering Manager, Ordering');
  await page.getByLabel('On the team since').fill('2024-03');
  await dialog(page).getByRole('button', { name: 'Add person' }).click();
  await expect(page.getByRole('region', { name: 'Members' })).toContainText('Nadia Orlow');

  await page.getByRole('region', { name: 'Where we stand' }).getByRole('button', { name: 'Update' }).click();
  await dialog(page).getByLabel('Relationship').selectOption('active');
  await dialog(page).getByLabel('Openness').selectOption('open');
  await dialog(page).getByLabel('Who gave the impression').selectOption({ label: 'Nadia Orlow' });
  await look(page, 'form-relationship');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'Where we stand' })).toContainText('Active');
  await undo(page).click();
  await expect(page.getByRole('region', { name: 'Where we stand' })).toContainText('You have not recorded a relationship');

  await page.getByRole('button', { name: 'Confirm a lead' }).click();
  await dialog(page).getByRole('button', { name: 'Save lead' }).click();
  await expect(page.getByRole('button', { name: 'Change the lead' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a priority' }).click();
  await page.getByLabel('What the team is trying to do').fill('Fewer late orders');
  await page.keyboard.press('Enter');
  const evidence = page.getByRole('region', { name: 'Evidence for Fewer late orders' });
  await expect(evidence).toContainText('You entered this');
  await evidence.getByRole('button', { name: 'Remove my entry' }).click();
  await expect(evidence).toBeHidden();
  await undo(page).click();
  await expect(evidence).toBeVisible();
  await page.getByRole('button', { name: 'Add note' }).click();
  await page.getByLabel('Note', { exact: true }).fill('Ask about the June launch.');
  await dialog(page).getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText('Ask about the June launch.')).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/own-team-1440.png', fullPage: true });
});

test('a CSV file shows a preview, and an entered value survives it', async ({ page }) => {
  await page.goto('/people');
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const csv = 'First Name,Last Name,Account Name,Title,Team,Mailing City\nNadia,Orlow,Larkfield Foods,Software Engineer,Ordering,Austin\nOmar,Tiede,Larkfield Foods,Staff Engineer,Ordering,Denver\nLena,Falk,Larkfield Foods,Engineer,Ordering,Berlin\n';
  await page.setInputFiles('input[type=file]', { name: 'contacts.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(dialog(page)).toContainText('Your title stays “Engineering Manager, Ordering”');
  await expect(dialog(page).getByRole('row', { name: /Lena Falk/ })).toContainText('Skipped');
  await look(page, 'import');
  await dialog(page).getByRole('button', { name: /^Import \d row/ }).click();
  await expect(dialog(page)).toBeHidden();
  await h1(page, 'People');
  await expect(page.getByRole('row', { name: /Nadia Orlow/ })).toContainText('Engineering Manager, Ordering');
  await expect(page.getByRole('row', { name: /Omar Tiede/ })).toContainText('Staff Engineer');
  await expect(page.getByText('Lena Falk')).toBeHidden();
  await undo(page).click();
  await expect(page.getByRole('row', { name: /Omar Tiede/ })).toBeHidden();
});

test('any record can be found from the keyboard alone', async ({ page }) => {
  await page.goto('/'); await h1(page, 'Your accounts');
  for (const [type, name] of [['orl', 'Nadia Orlow'], ['orderi', 'Ordering'], ['lark', 'Larkfield Foods']] as const) {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type(type);
    await expect(page.getByRole('option', { selected: true })).toContainText(name);
    if (type === 'orl') await look(page, 'palette');
    await page.keyboard.press('Enter');
    await h1(page, name);
  }
  for (const [key, name] of [['h', 'Your accounts'], ['t', 'Teams'], ['p', 'People'], ['a', 'Accounts']] as const) { await page.keyboard.press('g'); await page.keyboard.press(key); await h1(page, name); }
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});

test('a person is deleted for good after a confirmation, and is not added again by accident', async ({ page }) => {
  await page.goto('/people');
  await page.getByRole('link', { name: 'Nadia Orlow' }).click();
  const held = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export everything held' }).click();
  expect((await held).suggestedFilename()).toMatch(/^person-.*\.json$/);
  await page.getByRole('button', { name: 'Delete this person' }).click();
  await expect(dialog(page)).toContainText('It cannot be undone');
  await dialog(page).getByRole('button', { name: 'Delete for good' }).click();
  await h1(page, 'Ordering');
  await expect(page.getByText('Nadia Orlow', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Add a person' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Nadia Orlow');
  await dialog(page).getByRole('button', { name: 'Add person' }).click();
  await expect(dialog(page).getByRole('alert')).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Add anyway' })).toBeVisible();
});

test('an agent is set up with a plan, schedule and budget, and runs', async ({ page }) => {
  await page.goto('/agents');
  await page.getByRole('button', { name: 'Add an agent' }).click();
  await page.getByLabel('Agent name').fill('Monday clean-up');
  await page.getByLabel('Each month').fill('5');
  await page.getByLabel(/Read Google Alerts/).check();
  await page.getByRole('button', { name: 'Add agent' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('Add at least one Google Alerts feed');
  await page.getByRole('button', { name: 'Add a feed' }).click();
  await page.getByLabel('Link for feed 1').fill('https://www.google.com/alerts/feeds/1/2');
  await look(page, 'form-agent');
  await page.getByLabel(/Read Google Alerts/).uncheck();
  await page.getByRole('button', { name: 'Add agent' }).click();
  const card = page.getByRole('region', { name: 'Monday clean-up', exact: true });
  await expect(card).toContainText('Every Monday at 7:00 AM');
  await expect(card).toContainText('$0.00 of $5 this month');
  await card.getByRole('button', { name: 'Run now: Monday clean-up' }).click();
  await expect(card).toContainText('1 thin team page');
  await look(page, 'agents');
  await card.getByRole('button', { name: 'Pause Monday clean-up' }).click();
  await expect(card.getByText('Paused')).toBeVisible();
  await card.getByRole('link', { name: /Open team/ }).click();
  await h1(page, 'Ordering');
});

test('an access key is shown once, works, and can be removed', async ({ page, playwright }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Create a key' }).click();
  await page.getByLabel('Which program is it for?').fill('Claude Code');
  await page.getByRole('button', { name: 'Create key' }).click();
  await expect(dialog(page)).toContainText('claude mcp add --transport http orgsight http://127.0.0.1:4320/mcp');
  const token = (await dialog(page).locator('code').first().textContent())!;
  await look(page, 'form-key');
  const other = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:4320', extraHTTPHeaders: { authorization: `Bearer ${token}` } });
  expect((await other.get('/api/v1/teams')).status()).toBe(200);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText(token)).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove the key for Claude Code' }).click();
  await expect(page.getByText('No program has access.')).toBeVisible();
  expect((await other.get('/api/v1/teams')).status()).toBe(401);
  await other.dispose();
});

test('settings: cap, regions, backup, undo list and the sample', async ({ page }) => {
  await page.goto('/settings');
  await page.getByLabel(/Monthly spending cap/).fill('25');
  await page.getByRole('button', { name: 'Save cap' }).click();
  await expect(page.getByText('Cap $25.')).toBeVisible();
  await page.getByLabel('United Kingdom').uncheck();
  await expect(page.getByLabel('United Kingdom')).not.toBeChecked();
  await page.getByRole('button', { name: 'Back up now' }).click();
  await expect(page.getByText('No backup yet.')).toBeHidden();
  await expect(page.getByRole('region', { name: 'Recent changes' })).toContainText('Added Larkfield Foods');
  await look(page, 'own-settings');
  await page.getByRole('button', { name: 'Open the sample' }).click();
  await expect(page.getByRole('link', { name: 'Sample data' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove sample data' }).click();
  await dialog(page).getByRole('button', { name: 'Remove sample data' }).click();
  await expect(page.getByRole('link', { name: 'Sample data' })).toBeHidden();
  await page.goto('/accounts');
  await expect(page.getByRole('link', { name: 'Larkfield Foods' })).toBeVisible();
});
