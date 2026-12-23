# fansign

Write a list of names in handwriting onto the whiteboard or sheet of paper in a photo. The text is perspective-warped to the board's corners. Live at https://fansign.bysnstudio.com/

Static site, no build step: serve the folder with any static server (e.g. `python3 -m http.server`) and open it.

## What it does

- Finds the board in each photo: white, coloured or black, tilted, partly outside the frame, or with fingers over the edge. Drag the corners if it is off; a magnifier helps you line them up.
- Works out the paper's real proportions from the corners, so letters are not stretched. You can still pick a size.
- Writes a message on every board. `{name}` becomes each name.
- Lighter ink on a dark board paints over it. Dark ink on a light board lets the paper texture show through.
- 28 handwriting fonts, including Japanese, Korean and Chinese, or upload your own. When a font has no glyph for a character, a matching handwriting font steps in.
- Behind fingers: finds fingers, hair and sleeves in front of the board and keeps the writing behind them. The Mask brush adds what it missed, and Erase takes away what it hid by mistake.
- Undo and redo for everything: names, corners, masks, style and removed photos.
- Save one photo or all of them (ZIP) as PNG or JPG at full size, copy, or use the phone's share sheet.
- Add photos with the picker, by dropping them on the page, or by pasting.
- Style settings and the name list are remembered in this browser. Photos are not stored or uploaded.

## Keyboard

- ↑/↓ step through names. ⌘S / Ctrl+S downloads the current one. ⌘Z / Ctrl+Z undoes, with Shift it redoes.
- Z zooms to the board, M turns the mask brush on (hold Alt to erase). Double-click a slider to reset it.
- Tab to the preview, press 1 to 4 to pick a board corner, then use the arrow keys (hold Shift for bigger steps).

## Code

| File | |
| --- | --- |
| `app.js` | Interface: names, photos, settings, undo, saving |
| `js/detect.js` | Finds the board's corners |
| `js/hands.js` | Finds fingers and hair in front of the board |
| `js/geometry.js` | Perspective maths, paper proportions |
| `js/text.js` | Lays out the handwriting and its effects |
| `js/render.js` | Warps the text onto the photo |
| `js/fonts.js` | Loads only the font slices a name needs |
| `js/names.js`, `js/zip.js` | Name list helpers, ZIP writer |

Tests (Node 22 or newer; the second needs Playwright):

```
node --test tests/unit.test.mjs
node tests/browser.mjs
```

Cloudflare publishes `main` to the live site and gives every other branch its own preview link. `wrangler.jsonc` holds the settings, and `.assetsignore` lists what stays off the website.

`tools/build-fonts.mjs` rebuilds `fonts/` and `js/font-data.js` from the Fontsource packages. `tools/build-images.mjs` redraws the share image and app icons. Each font's licence is in its folder.
