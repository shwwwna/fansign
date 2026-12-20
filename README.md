# fansign

Write a list of names in handwriting onto the whiteboard in a photo. The text is perspective-warped to the board's corners.

Static site, no build step: open `index.html` through any static server (e.g. `python3 -m http.server`).

- Board corners are auto-detected, then draggable.
- "Rotate text 90°" changes which board edge is treated as the top.
- Fonts are bundled in `fonts/` (from Fontsource, OFL licensed). You can also upload your own.
