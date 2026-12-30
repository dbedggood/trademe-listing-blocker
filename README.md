# Trade Me Listing Blocker

Tired of seeing the same rentals over and over on Trade Me? This adds an **Ignore** button to every property. Ignored properties turn grey in the search list and on the map, so you can skip straight past them.

It's a free add-on for the Chrome browser on a computer. It doesn't work on phones or in the Trade Me app. It isn't made by or connected to Trade Me.

## Installing it

You only need to do this once.

1. **[Click here to download it](https://github.com/dbedggood/trademe-listing-blocker/archive/refs/heads/main.zip).** A ZIP file will appear in your Downloads.
2. **Unzip it.** On Windows, right-click the file and choose **Extract All**. On a Mac, double-click it.
3. **Move the unzipped folder somewhere safe**, like Documents. Chrome needs it to stay there, so don't delete or move it later.
4. **Open Chrome's extensions page.** Type `chrome://extensions` into the address bar at the top and press Enter.
5. **Turn on "Developer mode"** using the switch in the top right corner. This lets Chrome use add-ons that aren't from its store.
6. **Click "Load unpacked"** in the top left. Open the folder you unzipped, choose the folder inside it called **extension**, and confirm.
7. **Refresh Trade Me** if you already had it open.

## Using it

| Where you are | What to do |
| --- | --- |
| **Search list** | Click **Ignore** in the corner of a property. It turns grey. |
| **Map** | Click a pin, then click **Ignore** on the little box that pops up. The pin turns grey. |
| **A property's own page** | Click **Ignore** in the bottom left corner of the screen. |

**Changed your mind?** Click **Ignored (undo)** on the property.

**Want to see everything you've ignored?** Click the puzzle piece at the top right of Chrome, then **Trade Me Listing Blocker**. Click **Restore** next to a property to stop ignoring it.

## Common questions

**Why is an ignored property showing up as normal again?**
The agent has probably taken it down and listed it again. Trade Me treats that as a brand new listing, so you'll need to ignore it again.

**Why is a pin still green after I ignored a property?**
Several properties can share one pin, such as flats in the same building. It turns grey once you've ignored all of them.

**Can anyone see what I've ignored?**
No. Your list is saved only in Chrome on your computer. That also means it won't appear on your other devices, and it's deleted if you remove the add-on.

**How do I get a newer version?**
Download it again and copy the new files over the old ones, in the same folder. Then go to `chrome://extensions`, click the round arrow on Trade Me Listing Blocker, and refresh Trade Me.

**It stopped working. What happened?**
Trade Me may have changed their website. Try getting the newest version, or [report the problem here](https://github.com/dbedggood/trademe-listing-blocker/issues).

## For developers

```bash
npm install && npx playwright install chromium && npm test
```

Tests run against a synthetic page, not the live site. Requires Chrome 111 or later. Licensed under [MIT](LICENSE).
