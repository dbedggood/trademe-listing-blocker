// Runs in the page's own JS context. Map pins carry no listing ID, so pass the
// coordinates in each property search response to content.js, which matches them up.
(() => {
  const SEARCH = /^https:\/\/api\.trademe\.co\.nz\/v1\/search\/property\//;
  const originalFetch = window.fetch;

  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    if (SEARCH.test(response.url) && response.ok) {
      response.clone().json().then(({ List }) => {
        const listings = (List ?? [])
          .filter((l) => l.GeographicLocation)
          .map((l) => [String(l.ListingId), l.GeographicLocation.Latitude, l.GeographicLocation.Longitude]);
        window.postMessage({ type: 'tmlb-search-results', listings }, location.origin);
      }).catch(() => {}); // Never let our copy of the response affect the page.
    }
    return response;
  };
})();
