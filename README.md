# fansign

Write a list of names in handwriting onto the whiteboard in a photo. The text is perspective-warped to the board's corners.

Static site, no build step: open `index.html` through any static server (e.g. `python3 -m http.server`).

- Board corners are auto-detected, then draggable.
- "Rotate text 90°" changes which board edge is treated as the top.
- Fonts are bundled in `fonts/` (from Fontsource, OFL licensed), including Japanese handwriting fonts. You can also upload your own.
- Add photos with the picker, by dropping them on the page, or by pasting (⌘V / Ctrl+V).
- While you drag a corner, a magnifier shows the photo at 4× so you can line it up with the board's edge.
- ↑/↓ step through names; ⌘S / Ctrl+S downloads the current one. Double-click a slider to reset it.
- Style settings and the name list are remembered in this browser. Photos are not stored.

## Keyboard

- Tab to a name and press Enter to select it. ↑/↓ step through names.
- Tab to the preview, press 1 to 4 to pick a board corner, then use the arrow keys (hold Shift for bigger steps).
