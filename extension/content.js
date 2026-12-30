(() => {
  const PREFIX = 'ignored:'; // one storage key per listing, so tabs can't overwrite each other
  const PROPERTY_PAGE = /^\/(a\/)?property(\/|$)/;
  const LISTING_PATH = /^\/(?:a\/)?property\/.*\/listing\/(\d+)(?:\/|$)/;
  const PIN = 'tm-core-marker-dropdown';
  // A listing card never contains these; reaching one means we climbed too far.
  const PAGE_CHROME = `h1, form, nav, header, footer, main, select, input:not([type=checkbox]), tm-core-map, cdk-virtual-scroll-viewport, ${PIN}, .tm-core-marker-dropdown__icon`;

  const ignored = new Set();
  const searches = []; // recent results as Map of location -> { location, x, y, ids }, newest first
  const pinLocations = new WeakMap();
  let scheduled = false;

  const pathId = (path) => path.match(LISTING_PATH)?.[1];

  function linkId(a) {
    if (a.origin !== location.origin) return;
    return pathId(a.pathname);
  }

  function listingLinks(root) {
    return [...root.querySelectorAll('a[href*="/listing/"]')].filter(linkId);
  }

  // Trade Me's component names aren't a stable API, so a card is defined
  // structurally: the largest ancestor whose listing links all share one ID.
  function findCard(link) {
    const id = linkId(link);
    let card = link;
    for (let el = link.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.matches(PAGE_CHROME) || el.querySelector(PAGE_CHROME)) break;
      if (listingLinks(el).some((a) => linkId(a) !== id)) break;
      card = el;
    }
    return card === link ? null : card;
  }

  function describe(card, link) {
    const source = card.querySelector('h2, h3, h4, [role=heading]') ?? link;
    const title = source.textContent.replace(/\s+/g, ' ').trim().slice(0, 150);
    return { title, url: link.origin + link.pathname };
  }

  async function toggle(id, details, button) {
    try {
      if (ignored.has(id)) await chrome.storage.local.remove(PREFIX + id);
      else await chrome.storage.local.set({ [PREFIX + id]: { ...details, ignoredAt: Date.now() } });
    } catch (err) {
      // Typically the extension was updated while this page was open.
      console.error('Trade Me Listing Blocker:', err);
      button.title = 'Could not save. Try reloading the page.';
      button.classList.add('tmlb-error');
    }
  }

  function createButton(className, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick(button);
    });
    return button;
  }

  function addButton(card) {
    const button = createButton('tmlb-toggle', () => {
      // Resolve at click time: the site may have reused this element for another listing.
      const link = listingLinks(card)[0];
      if (link) toggle(linkId(link), describe(card, link), button);
    });
    card.append(button);
    return button;
  }

  // Writing unconditionally would retrigger the MutationObserver forever.
  function setLabel(button, isIgnored) {
    const label = isIgnored ? 'Ignored (undo)' : 'Ignore';
    if (button.textContent !== label) button.textContent = label;
  }

  function mark(card, id) {
    const isIgnored = ignored.has(id);
    card.setAttribute('data-tmlb-card', id);
    card.toggleAttribute('data-tmlb-ignored', isIgnored);
    const button = card.querySelector(':scope > .tmlb-toggle') ?? addButton(card);
    setLabel(button, isIgnored);
  }

  function clear(card) {
    card.removeAttribute('data-tmlb-card');
    card.removeAttribute('data-tmlb-ignored');
    card.querySelector(':scope > .tmlb-toggle')?.remove();
  }

  // The button for the listing whose own page is open.
  function updatePageButton() {
    const id = pathId(location.pathname);
    let button = document.querySelector('.tmlb-page-toggle');
    if (!id || !document.body) return button?.remove();
    if (!button) {
      button = createButton('tmlb-page-toggle', () => {
        const title = document.querySelector('h1')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
        toggle(pathId(location.pathname), { title, url: location.origin + location.pathname }, button);
      });
      document.body.append(button);
    }
    button.toggleAttribute('data-tmlb-ignored', ignored.has(id));
    setLabel(button, ignored.has(id));
  }

  // Google Maps lays pins out in Web Mercator, so pixels are a scale and offset
  // away from these units (y grows downwards in both).
  function project(lat, lng) {
    const rad = Math.PI / 180;
    return { x: lng * rad, y: -Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2)) };
  }

  function groupByLocation(listings) {
    const groups = new Map();
    for (const [id, lat, lng] of listings) {
      const key = `${lat},${lng}`;
      if (!groups.has(key)) groups.set(key, { location: key, ...project(lat, lng), ids: [] });
      groups.get(key).ids.push(id);
    }
    return groups;
  }

  function bounds(points) {
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }

  // Returns the location of each pin, or null unless every pin lines up with one.
  // Position, not DOM order: the site reuses pins between searches.
  function matchPins(pins, groups) {
    if (!pins.length || pins.length !== groups.length) return null;
    const from = bounds(groups);
    const to = bounds(pins);
    const scale = from.width > from.height ? to.width / from.width
      : from.height ? to.height / from.height : 0;
    const placed = groups.map((g) => ({
      location: g.location,
      x: (g.x - from.x) * scale + to.x,
      y: (g.y - from.y) * scale + to.y,
    }));
    const matches = [];
    for (const pin of pins) {
      let best;
      let bestDistance = 1; // px
      for (const group of placed) {
        const distance = Math.hypot(group.x - pin.x, group.y - pin.y);
        if (distance < bestDistance) [best, bestDistance] = [group, distance];
      }
      if (!best) return null;
      matches.push(best.location);
    }
    return matches;
  }

  function updatePins() {
    const elements = [...document.querySelectorAll(PIN)];
    if (!elements.length) return;
    // A pin's bottom centre marks the spot. Its corner won't do, as pins vary in size.
    const pins = elements.map((el) => ({
      x: parseFloat(el.style.left) + el.offsetWidth / 2,
      y: parseFloat(el.style.top) + el.offsetHeight,
    }));
    for (const groups of searches) {
      const matches = matchPins(pins, [...groups.values()]);
      if (!matches) continue;
      // Each pin element stays at one location for life, so remember it: positions
      // become too coarse to match when zoomed far in.
      elements.forEach((el, i) => pinLocations.set(el, matches[i]));
      break;
    }
    for (const el of elements) {
      const location = pinLocations.get(el);
      const group = searches.find((groups) => groups.has(location))?.get(location);
      // A pin can stand for several listings, e.g. flats in one building.
      el.toggleAttribute('data-tmlb-ignored-pin', group?.ids.every((id) => ignored.has(id)) ?? false);
    }
  }

  function scan() {
    scheduled = false;
    updatePageButton();
    updatePins();
    const cards = new Map();
    if (PROPERTY_PAGE.test(location.pathname)) {
      const currentId = pathId(location.pathname); // has its own button
      const seen = new Set();
      for (const link of listingLinks(document)) {
        const id = linkId(link);
        if (id === currentId || seen.has(link)) continue;
        const card = findCard(link);
        if (!card) continue;
        listingLinks(card).forEach((a) => seen.add(a));
        cards.set(card, id);
      }
    }
    for (const card of document.querySelectorAll('[data-tmlb-card]')) {
      if (!cards.has(card)) clear(card);
    }
    for (const [card, id] of cards) mark(card, id);
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(scan);
  }

  function addSearch(listings) {
    searches.unshift(groupByLocation(listings));
    searches.length = Math.min(searches.length, 20); // the site can go back to a cached search
    schedule();
  }

  // On a full page load the results are server-rendered into the page's state,
  // so there is no request for search-results.js to see.
  function readServerState() {
    const json = document.getElementById('frend-state')?.textContent;
    if (!json) return;
    try {
      const { search, listing } = JSON.parse(json).NGRX_STATE;
      const details = listing.cachedSearchResults.entities;
      for (const { item } of Object.values(search.entities)) {
        addSearch((item?.list ?? [])
          .map((id) => [String(id), details[id]?.item?.geographicLocation])
          .filter(([, location]) => location)
          .map(([id, { latitude, longitude }]) => [id, latitude, longitude]));
      }
    } catch (err) {
      console.warn('Trade Me Listing Blocker: could not read search results from the page', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', readServerState);
  } else {
    readServerState();
  }

  window.addEventListener('message', ({ source, origin, data }) => {
    if (source !== window || origin !== location.origin || data?.type !== 'tmlb-search-results') return;
    addSearch(data.listings);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (!key.startsWith(PREFIX)) continue;
      const id = key.slice(PREFIX.length);
      if (newValue) ignored.add(id);
      else ignored.delete(id);
    }
    schedule();
  });

  chrome.storage.local.get(null).then((items) => {
    for (const key of Object.keys(items)) {
      if (key.startsWith(PREFIX)) ignored.add(key.slice(PREFIX.length));
    }
    // Trade Me is a single-page app: results and links change without a page load.
    // Style changes only matter on pins, which are positioned after being added.
    new MutationObserver((records) => {
      if (records.some((r) => r.attributeName !== 'style' || r.target.matches(PIN))) schedule();
    }).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'style'],
    });
    schedule();
  });
})();
