# Pylon apps

The catalog of apps made for Pylon. Pylon reads `dist/`: a signed index and each app's bundle.

- `apps/<id>/`: an app (app.json, page/, functions.js) and its `catalog.json`:
  `{ "v": 1, "blurb": "One line for people", "cat": "Work", "notes": "What's new", "icon": "icon.svg" }`
- `dist/`: built and signed by Pylon's `bin/pylon-catalog.js build`. Don't edit it by hand.

To publish, from the Pylon repo:

    node bin/pylon-catalog.js build ../pylon-apps --key ~/.config/pylon/catalog-key.pem

then commit and push `apps/` and `dist/`.
