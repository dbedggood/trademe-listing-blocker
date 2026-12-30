# trademe-listing-blocker

Chrome extension that greys out property listings you want to ignore on [Trade Me](https://www.trademe.co.nz/a/property).

- Each listing card on property pages gets an **Ignore** button. Click it again to undo.
- A listing's own page gets the same button in the bottom-left corner.
- Map pins are greyed out too. A pin shared by several listings is greyed once all of them are ignored.
- The toolbar popup lists ignored listings and can restore them.
- Ignored listings are stored in this browser only (`chrome.storage.local`).

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension` directory.

## Test

```bash
npm install && npx playwright install chromium && npm test
```

Tests run against a synthetic page, not the live site.
