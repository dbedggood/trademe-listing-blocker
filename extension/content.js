(() => {
  const PREFIX = 'ignored:'; // one storage key per listing, so tabs can't overwrite each other
  const PROPERTY_PAGE = /^\/(a\/)?property(\/|$)/;
  const LISTING_PATH = /^\/(?:a\/)?property\/.*\/listing\/(\d+)(?:\/|$)/;
  // A listing card never contains these; reaching one means we climbed too far.
  const PAGE_CHROME = 'h1, form, nav, header, footer, main, input:not([type=checkbox])';

  const ignored = new Set();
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
    return { title, url: link.origin + link.pathname, ignoredAt: Date.now() };
  }

  async function toggle(card, button) {
    // Resolve at click time: the site may have reused this element for another listing.
    const link = listingLinks(card)[0];
    if (!link) return;
    const id = linkId(link);
    try {
      if (ignored.has(id)) await chrome.storage.local.remove(PREFIX + id);
      else await chrome.storage.local.set({ [PREFIX + id]: describe(card, link) });
    } catch (err) {
      // Typically the extension was updated while this page was open.
      console.error('Trade Me Listing Blocker:', err);
      button.title = 'Could not save. Try reloading the page.';
      button.classList.add('tmlb-error');
    }
  }

  function addButton(card) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tmlb-toggle';
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggle(card, button);
    });
    card.append(button);
    return button;
  }

  function mark(card, id) {
    const isIgnored = ignored.has(id);
    card.setAttribute('data-tmlb-card', id);
    card.toggleAttribute('data-tmlb-ignored', isIgnored);
    const button = card.querySelector(':scope > .tmlb-toggle') ?? addButton(card);
    const label = isIgnored ? 'Ignored (undo)' : 'Ignore';
    // Writing unconditionally would retrigger the MutationObserver forever.
    if (button.textContent !== label) button.textContent = label;
  }

  function clear(card) {
    card.removeAttribute('data-tmlb-card');
    card.removeAttribute('data-tmlb-ignored');
    card.querySelector(':scope > .tmlb-toggle')?.remove();
  }

  function scan() {
    scheduled = false;
    const cards = new Map();
    if (PROPERTY_PAGE.test(location.pathname)) {
      const currentId = pathId(location.pathname); // never ignore the listing being viewed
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
    new MutationObserver(schedule).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href'],
    });
    schedule();
  });
})();
