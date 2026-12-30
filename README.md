# trademe-listing-blocker

Chrome extension that greys out [Trade Me property](https://www.trademe.co.nz/a/property) listings you want to ignore, in search results and on the map.

Unofficial: not affiliated with Trade Me.

## Install

Needs Chrome 111 or later.

1. [Download the ZIP](https://github.com/dbedggood/trademe-listing-blocker/archive/refs/heads/main.zip) and unzip it somewhere permanent. Chrome runs the extension from that folder, so don't delete it. (Or `git clone` this repo.)
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `extension` folder inside the unzipped folder.
5. Reload any Trade Me tabs you already have open.

To update, replace the files in the same folder (or `git pull`), click the reload icon on the extension's card in `chrome://extensions`, then reload your Trade Me tabs. Keep the folder in the same place: loading it from a different path can make Chrome treat it as a new extension with an empty list.

## Use

- **Search results:** click **Ignore** on a listing to grey it out. Click **Ignored (undo)** to bring it back.
- **Map:** pins for ignored listings turn grey. Click a pin to ignore or restore its listing from the popup. A pin shared by several listings turns grey once all of them are ignored.
- **Property page:** use the button in the bottom-left corner.
- **See everything you've ignored:** click the extension's toolbar icon (it may be under the puzzle-piece menu). **Restore** removes a listing from the list.

## Good to know

- Your ignored list is stored only in your browser. It doesn't sync, and removing the extension deletes it.
- Listings are ignored by ID, so a property that is relisted under a new ID shows up as normal again.
- Map pins are matched to listings using Trade Me's internal page structure. If that changes, pins may stop turning grey.

## Development

```bash
npm install && npx playwright install chromium && npm test
```

Tests run against a synthetic page, not the live site.

## Licence

[MIT](LICENSE)
