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
const page_ = (ids, state = '') => `<!doctype html><body>${state}<main><h1>Results</h1>
  <div id="results">${ids.map(card).join('')}</div></main></body>`;

// 52 and 53 share a building.
const MAP_LISTINGS = [[51, -36.85, 174.76], [52, -41.29, 174.78], [53, -41.29, 174.78], [54, -43.53, 172.64]]
  .map(([ListingId, Latitude, Longitude]) => ({ ListingId, GeographicLocation: { Latitude, Longitude } }));
const STATE = `<script id="frend-state" type="application/json">${JSON.stringify({ NGRX_STATE: {
  search: { entities: { q: { item: { list: MAP_LISTINGS.map((l) => l.ListingId) } }, empty: {} } },
  listing: { cachedSearchResults: { entities: Object.fromEntries(MAP_LISTINGS.map((l) => [l.ListingId, {
    item: { geographicLocation: { latitude: l.GeographicLocation.Latitude, longitude: l.GeographicLocation.Longitude } },
  }])) } },
} })}</script>`;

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
  await context.route('https://api.trademe.co.nz/**', (route) => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: { List: MAP_LISTINGS },
  }));
  await context.route('https://www.trademe.co.nz/**', (route) => {
    const ids = new URL(route.request().url()).searchParams.get('ids')?.split(',') ?? ['1', '2', '3'];
    return route.fulfill({ contentType: 'text/html', body: page_(ids, new URL(route.request().url()).searchParams.has('state') ? STATE : '') });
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
  await page.waitForTimeout(300); // let the scan triggered by the label change finish
  const mutations = await page.evaluate(() => new Promise((resolve) => {
    let n = 0;
    new MutationObserver((m) => { n += m.length; })
      .observe(document, { childList: true, subtree: true, attributes: true });
    setTimeout(() => resolve(n), 500);
  }));
  assert.equal(mutations, 0);
});

test('does not treat the viewed listing as a card, and leaves non-property pages alone', async () => {
  await page.goto(`${BASE}/auckland/listing/30?ids=30,31`);
  await page.locator('[data-tmlb-card="31"]').waitFor();
  assert.equal(await page.locator('[data-tmlb-card="30"]').count(), 0);
  await page.goto('https://www.trademe.co.nz/a/my-trade-me/watchlist?ids=3,31');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.tmlb-toggle').count(), 0);
});

test('listing page has its own button, shared with search', async () => {
  await page.goto(`${BASE}/auckland/listing/60?ids=61`);
  await page.locator('.tmlb-page-toggle').click();
  await page.locator('.tmlb-page-toggle[data-tmlb-ignored]').waitFor();
  await page.goto(`${BASE}/search?ids=60,61`);
  await waitIgnored(['House 60']);
  assert.equal(await page.locator('.tmlb-page-toggle').count(), 0);
  await page.goto(`${BASE}/auckland/listing/60?ids=61`);
  await page.getByRole('button', { name: 'Ignored (undo)' }).click();
  await page.getByRole('button', { name: 'Ignore', exact: true }).first().waitFor();
});

for (const source of ['response', 'state']) test(`greys map pins by position, using the search ${source}`, async () => {
  await page.goto(`${BASE}/search?ids=51,52,53${source === 'state' ? '&state' : ''}`);
  await toggle(51);
  await toggle(52);
  await waitIgnored(['House 51', 'House 52']);
  await page.evaluate(async ([popup, useFetch]) => {
    if (useFetch) await (await fetch('https://api.trademe.co.nz/v1/search/property/rental.json')).json();
    const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    // Like the site: the pin's bottom centre marks the spot, whatever its size.
    const pin = (name, lat, lng, w = 40, h = 49) => {
      const el = document.createElement('tm-core-marker-dropdown');
      el.id = name;
      el.style.cssText = `position:absolute;width:${w}px;height:${h}px;left:${lng * Math.PI / 180 * 2000 - 5900 - w / 2}px;top:${-merc(lat) * 2000 - 1200 - h}px`;
      return el;
    };
    const map = document.createElement('tm-core-map');
    // Deliberately not in result order.
    map.append(pin('chch', -43.53, 172.64), pin('akl', -36.85, 174.76), pin('wlg', -41.29, 174.78, 32, 48));
    map.querySelector('#chch').innerHTML = `<div><button><i class="tm-core-marker-dropdown__icon"></i></button><div class="popup">${popup}</div></div>`;
    document.querySelector('main').append(map);
  }, [card(54), source === 'response']);
  const grey = (ids) => page.waitForFunction((want) =>
    [...document.querySelectorAll('[data-tmlb-ignored-pin]')].map((e) => e.id).join() === want,
  ids, { timeout: 5000 });
  await grey('akl');
  await toggle(53);
  await grey('akl,wlg');
  // Positions get too coarse to match when zoomed far in; matched pins are remembered.
  await page.evaluate(() => { document.querySelector('#wlg').style.left = '5000px'; });
  await page.waitForTimeout(200);
  await grey('akl,wlg');
  // An open popup is a card of its own; the pin and map around it are not.
  assert.equal(await page.locator('#chch .popup[data-tmlb-card="54"]').count(), 1);
  assert.equal(await page.locator('tm-core-map[data-tmlb-card], tm-core-marker-dropdown[data-tmlb-card]').count(), 0);
  await toggle(51);
  await grey('wlg');
  await toggle(52);
  await toggle(53);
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
