# trademe-listing-blocker

Chrome extension that hides individual property listings on [Trade Me](https://www.trademe.co.nz/a/property).

- Each listing card on property pages gets a **Hide** button, with undo.
- The toolbar popup lists hidden listings and can unhide them.
- Hidden listings are stored in this browser only (`chrome.storage.local`).

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension` directory.

## Test

```bash
npm install && npx playwright install chromium && npm test
```

Tests run against a synthetic page, not the live site.
