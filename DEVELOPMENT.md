# Development guide

[Architecture](ARCHITECTURE.md)

Run these from the project root using Python 3, Node 18+ and Edge or another Chromium executable.

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open [the modular app](http://127.0.0.1:8000/src/). In another terminal run the release checks.

```powershell
node scripts/test.cjs
python scripts/build_offline.py
node scripts/browser-test.cjs
```

The smoke test defaults to Edge on Windows. Set BROWSER to the absolute Chromium executable elsewhere. It uses a temporary profile and mock MIDI. Test on hardware separately.

- To add a shape, export one in the Direction panel, change name and targets, then import it. To ship it, register it in src/profile.js. Common entries must be shared parameters.
- To change mutation, update generateCloud16 in src/genetics.js and keep zero mutation, bounds and locks covered. Update describe before adding discrete selectors.
- To add UI, modify src/index.html, src/studio.js and src/style.css. Include reproducible settings in studioSnapshot and restoreStudio.
- To add a script, update HTML, JS_FILES in the builder and STATIC_ASSETS in src/sw.js. Bump CACHE_NAME and rebuild offline. Never hand-edit the bundle.
- To add hardware, abstract the DN2 profile and machine transport first. Verify known parameter sends and gate release with a MIDI monitor before claiming compatibility.
