const PREFIX = 'ignored:';

async function render() {
  const items = Object.entries(await chrome.storage.local.get(null))
    .filter(([key]) => key.startsWith(PREFIX))
    .sort(([, a], [, b]) => b.ignoredAt - a.ignoredAt);

  document.getElementById('heading').textContent =
    items.length ? `Ignored listings (${items.length})` : 'No ignored listings';

  document.getElementById('list').replaceChildren(
    ...items.map(([key, { title, url }]) => {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.textContent = title || `Listing ${key.slice(PREFIX.length)}`;

      const button = document.createElement('button');
      button.textContent = 'Restore';
      button.addEventListener('click', () => chrome.storage.local.remove(key));

      const row = document.createElement('li');
      row.append(link, button);
      return row;
    }),
  );
}

chrome.storage.onChanged.addListener(render);
render();
