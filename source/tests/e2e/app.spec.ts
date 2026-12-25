import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const COUNTER = 'https://gradient-scout.goatcounter.com/count?p=/single-case-graphs/';

// Every test fails if the page contacts anything except its own files and the one counter,
// or if the browser reports an error.
const test = base.extend<{ guard: string[] }>({
  guard: [
    async ({ page, baseURL }, use) => {
      const origin = new URL(baseURL!).origin;
      const problems: string[] = [];
      const counted: string[] = [];
      page.on('request', (r) => {
        const url = r.url();
        if (/^(data|blob):/.test(url)) return;
        if (url === COUNTER && r.method() === 'GET') counted.push(url);
        else if (new URL(url).origin !== origin || r.method() !== 'GET') problems.push(`${r.method()} ${url}`);
      });
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => {
        // A blocked or offline counter is not the page's fault.
        if (m.type() === 'error' && !m.location().url.startsWith(COUNTER)) problems.push(m.text());
      });
      await page.goto('./');
      await use(problems);
      expect(problems).toEqual([]);
      expect(counted.length).toBe(origin.endsWith('.github.io') ? 1 : 0);
    },
    { auto: true },
  ],
});

const results = (page: Page) => page.getByTestId('results').locator('tbody tr');
const fill = (page: Page, t: string) => page.getByLabel(/Paste cells/).fill(t);
async function download(page: Page, button: string) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return readFileSync(await d.path());
}

for (const [name, panels, rows] of [
  ['Multiple baseline, 3 participants', 3, 3],
  ['Reversal (ABAB)', 1, 2],
  ['Two behaviors, 3 settings', 3, 6],
] as const)
  test(`sample: ${name}`, async ({ page }) => {
    await page.getByRole('button', { name }).click();
    await expect(page.getByTestId('figure').getByRole('img', { name: `Line graph with ${panels} panel` })).toBeVisible();
    await expect(results(page)).toHaveCount(rows);
    await expect(page.locator('.evidence svg')).toHaveCount(rows);

    const svg = (await download(page, 'Download SVG')).toString();
    expect(svg).toContain('data-role="phase-line"');
    const png = await download(page, 'Download PNG');
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(1950); // 6.5 inches at 300 dpi
    expect(png.subarray(37, 41).toString()).toBe('pHYs');
    expect((await download(page, 'Download effect sizes')).toString().trim().split('\r\n')).toHaveLength(rows + 1);
    expect((await download(page, 'Download data')).toString()).toContain('participant,session,phase');

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0].html}`)).toEqual([]);
  });

test('a file, then phases set by hand', async ({ page }) => {
  await page.getByLabel('CSV file').setInputFiles({
    name: 'x.csv', mimeType: 'text/csv',
    buffer: Buffer.from('session,Ana,Ben\n1,4,3\n2,5,4\n3,3,5\n4,9,4\n5,10,5\n6,11,9\n7,9,10\n8,10,11'),
  });
  await expect(page.getByText('There is nothing to compare yet')).toBeVisible();
  await expect(page.getByText('No phases were found')).toBeVisible();
  const add = page.getByRole('button', { name: 'Add a phase' });
  await add.first().click();
  await add.last().click();
  await page.getByLabel('from session').first().fill('4');
  await page.getByLabel('from session').last().fill('6');
  await page.getByLabel('Name of phase 2 for Ana').fill('Prompting');
  await expect(results(page)).toHaveCount(2);
  await expect(results(page).first()).toContainText('Baseline → Prompting');
  await expect(results(page).first()).toContainText('3 → 5');
  await expect(results(page).last()).toContainText('5 → 3');
  await expect(page.locator('[data-role="phase-line"]')).toHaveCount(1);
});

test('direction of improvement turns the effect around', async ({ page }) => {
  await page.getByRole('button', { name: 'Reversal (ABAB)' }).click();
  await expect(results(page).first()).toContainText('1.00');
  await page.getByLabel(/improvement means/).selectOption('increase');
  await expect(results(page).first()).toContainText('−1.00');
});

test('bad input explains itself and recovers', async ({ page }) => {
  await fill(page, 'session,phase,value\n1,A,2\n2,A,lots');
  await expect(page.getByText('"lots" is not a number')).toBeVisible();
  await expect(page.getByTestId('figure')).toHaveCount(0);
  await fill(page, 'session,phase,value\n1,A,2\n2,A,3\n3,B,8');
  await expect(page.getByTestId('figure')).toBeVisible();
  await expect(results(page)).toHaveCount(1);
});

test('pasting a table replaces the sample', async ({ page }) => {
  await page.getByLabel(/Paste cells/).focus();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'session\tphase\tMinutes on task\n1\tA\t2\n2\tA\t3\n3\tB\t8\n4\tB\t9');
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.getByLabel(/Paste cells/)).toHaveValue(/^session\tphase/);
  await expect(page.getByLabel('Vertical axis title')).toHaveValue('Minutes on task');
  await expect(page.getByLabel('Vertical maximum')).toHaveValue('');
});

test('works from the keyboard', async ({ page }) => {
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Open a CSV file' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(results(page)).toHaveCount(2);
});

test('the security policy blocks other hosts', async ({ page, guard }) => {
  const blocked = await page.evaluate(() => fetch('https://example.com/').then(() => false, () => true));
  expect(blocked).toBe(true);
  await page.waitForTimeout(100);
  expect(guard.join()).toContain('Content Security Policy');
  guard.length = 0; // the attempt was ours
});

test('report prints the graph and the numbers without the controls', async ({ page }) => {
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('figure')).toBeVisible();
  await expect(page.getByTestId('results')).toBeVisible();
  await expect(page.getByText('Improvement means: Percentage correct going up.')).toBeVisible();
  await expect(page.getByLabel(/Paste cells/)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeHidden();
});
