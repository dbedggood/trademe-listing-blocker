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
const toggle = (id) => page.locator(`[data-tmlb-card="${id}"] > .tmlb-toggle`).click();
const waitIgnored = (expected) => page.waitForFunction(
  (want) => JSON.stringify([...document.querySelectorAll('[data-tmlb-ignored] h3')]
    .map((h) => h.textContent)) === want,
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

test('greys out a listing, persists it across reload, and undoes', async () => {
  await page.goto(`${BASE}/search`);
  await toggle(2);
  await waitIgnored(['House 2']);
  const opacity = (id) => page.locator(`[data-tmlb-card="${id}"] > .card`)
    .evaluate((el) => getComputedStyle(el).opacity);
  assert.equal(await opacity(2), '0.3');
  assert.equal(await opacity(1), '1');
  await page.reload();
  await waitIgnored(['House 2']);
  await toggle(2);
  await waitIgnored([]);
});

test('handles results replaced or reused without a page load', async () => {
  await page.goto(`${BASE}/search?ids=10,11`);
  await toggle(10);
  await waitIgnored(['House 10']);
  await page.evaluate((html) => { document.querySelector('#results').innerHTML = html; }, card(12) + card(10));
  await waitIgnored(['House 10']);
  await page.evaluate(() => {
    const el = document.querySelectorAll('.card')[1];
    el.querySelectorAll('a').forEach((a) => { a.href = a.href.replace('/10', '/13'); });
  });
  await waitIgnored([]);
});

test('a single result does not take the page with it', async () => {
  await page.goto(`${BASE}/search?ids=20`);
  await toggle(20);
  await waitIgnored(['House 20']);
  assert.equal(await page.locator('[data-tmlb-ignored] h1').count(), 0);
});

test('does not keep mutating an idle page', async () => {
  await page.goto(`${BASE}/search`);
  await toggle(3);
  await waitIgnored(['House 3']);
  const mutations = await page.evaluate(() => new Promise((resolve) => {
    let n = 0;
    new MutationObserver((m) => { n += m.length; })
      .observe(document, { childList: true, subtree: true, attributes: true });
    setTimeout(() => resolve(n), 500);
  }));
  assert.equal(mutations, 0);
});

test('leaves the viewed listing and non-property pages alone', async () => {
  await page.goto(`${BASE}/auckland/listing/30?ids=30,31`);
  await page.locator('[data-tmlb-card="31"]').waitFor();
  assert.equal(await page.locator('[data-tmlb-card="30"]').count(), 0);
  await page.goto('https://www.trademe.co.nz/a/my-trade-me/watchlist?ids=3,31');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.tmlb-toggle').count(), 0);
});

test('popup lists ignored listings and restores them in open tabs', async () => {
  await page.goto(`${BASE}/search?ids=40,41`);
  await toggle(40);
  await waitIgnored(['House 40']);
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
  await waitIgnored([]);
});
