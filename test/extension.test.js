// Runs the real extension in Chromium against a synthetic page served at Trade Me's origin.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const EXTENSION = path.join(__dirname, '../extension');
const BASE = 'https://www.trademe.co.nz/a/property/residential/sale';
const card = (id) => `<div class="col"><div class="card">
  <a href="/a/property/residential/sale/auckland/listing/${id}?rsqid=x"><img alt=""></a>
  <a href="/a/property/residential/sale/auckland/listing/${id}"><h3>House ${id}</h3></a></div></div>`;
const page_ = (ids) => `<!doctype html><body><main><h1>Results</h1>
  <div id="results">${ids.map(card).join('')}</div></main></body>`;

let context, page;
const visible = () => page.locator('h3:visible').allTextContents();
const hide = (id) => page.locator(`[data-tmlb-card="${id}"] .tmlb-hide`).click();
const waitVisible = (expected) => page.waitForFunction(
  (want) => JSON.stringify([...document.querySelectorAll('h3')]
    .filter((h) => h.offsetParent).map((h) => h.textContent)) === want,
  JSON.stringify(expected), { timeout: 5000 });

before(async () => {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  await context.route('https://www.trademe.co.nz/**', (route) => {
    const ids = new URL(route.request().url()).searchParams.get('ids')?.split(',') ?? ['1', '2', '3'];
    return route.fulfill({ contentType: 'text/html', body: page_(ids) });
  });
});
after(() => context?.close());
beforeEach(async () => {
  await page?.close();
  page = await context.newPage();
});

test('hides a listing, keeps it hidden after reload, and undoes', async () => {
  await page.goto(`${BASE}/search`);
  await hide(2);
  await waitVisible(['House 1', 'House 3']);
  // The whole grid column goes, leaving no gap.
  assert.equal(await page.locator('.col:visible').count(), 2);
  await page.reload();
  await waitVisible(['House 1', 'House 3']);
  await hide(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await waitVisible(['House 1', 'House 3']);
});

test('handles results replaced or reused without a page load', async () => {
  await page.goto(`${BASE}/search?ids=10,11`);
  await hide(10);
  await waitVisible(['House 11']);
  await page.evaluate((html) => { document.querySelector('#results').innerHTML = html; }, card(10) + card(12));
  await waitVisible(['House 12']);
  await page.evaluate(() => {
    const el = document.querySelector('.card');
    el.querySelectorAll('a').forEach((a) => { a.href = a.href.replace('/10', '/13'); });
    el.querySelector('h3').textContent = 'House 13';
  });
  await waitVisible(['House 13', 'House 12']);
});

test('a single result does not take the page with it', async () => {
  await page.goto(`${BASE}/search?ids=20`);
  await hide(20);
  await waitVisible([]);
  assert.ok(await page.locator('h1').isVisible());
});

test('leaves the viewed listing and non-property pages alone', async () => {
  await page.goto(`${BASE}/auckland/listing/30?ids=30,31`);
  await page.locator('[data-tmlb-card="31"]').waitFor();
  assert.equal(await page.locator('[data-tmlb-card="30"]').count(), 0);
  await page.goto('https://www.trademe.co.nz/a/my-trade-me/watchlist?ids=2,31');
  await page.waitForTimeout(500);
  assert.deepEqual(await visible(), ['House 2', 'House 31']);
  assert.equal(await page.locator('.tmlb-hide').count(), 0);
});

test('popup lists hidden listings and unhides them in open tabs', async () => {
  await page.goto(`${BASE}/search?ids=40,41`);
  await hide(40);
  await waitVisible(['House 41']);
  const admin = await context.newPage();
  await admin.goto('chrome://extensions');
  const id = await admin.evaluate(async () =>
    (await chrome.developerPrivate.getExtensionsInfo())
      .find((e) => e.name === 'Trade Me Listing Blocker').id);
  await admin.goto(`chrome-extension://${id}/popup.html`);
  const row = admin.locator('li', { hasText: 'House 40' });
  assert.equal(await row.locator('a').getAttribute('href'), `${BASE}/auckland/listing/40`);
  await row.getByRole('button').click();
  await row.waitFor({ state: 'detached' });
  await admin.close();
  await waitVisible(['House 40', 'House 41']);
});
