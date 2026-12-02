# Notes for Claude

## Debugging

- `?debug=<categories>` in the page's address turns on more diagnostics, without changing what the
  application does. [docs/debugging.md](docs/debugging.md) lists the categories and the rules a new
  one must follow (`web/src/core/debug.ts`).
- **XR problems (WebXR, the headset): open the page with `?debug=xr`.** The XR script's log (errors,
  warnings, `Slicer XR:` messages, page opened / Slicer ready / page closing) is then:
  - printed by `python slicerweb.py dev` / `serve` in their terminal as `[page <address>] ...`;
  - kept in the page, wherever it was served from: `slicerXR.debugLog()` returns
    `[{ time, level, text }]`, readable from Playwright (`page.evaluate`) or remote DevTools.

  On a Quest over USB: `adb reverse tcp:<port> tcp:<port>`, then
  `adb shell am start -a android.intent.action.VIEW -d "http://localhost:<port>/?debug=xr" com.oculus.browser`.
  Without a headset, run `web/tests/xr/*.mjs` against the mock WebXR (docs/webxr.md, Tests).
  Without `?debug=xr` nothing is logged. An application whose `application.json` makes
  `developerMode` unavailable ignores `?debug`.
