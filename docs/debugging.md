# Debugging: `?debug`

`?debug=<categories>` in the page's address turns on more diagnostics for the categories named,
separated by commas (`?debug=xr`), or for all of them (`?debug=*`). An unknown name is reported in
the console and ignored. The address is read once, when the page starts (`web/src/core/debug.ts`).

| Category | What it does |
|---|---|
| `xr` | the XR log: see [below](#xr-the-xr-log) |

## What `?debug` may do

A link with `?debug` in it can be sent to anyone, so it gives whoever sent it nothing:

- **It only observes.** It collects and shows more of what happens; it never changes what the
  application does or allows. A feature that `application.json` turns off stays off.
- **What it collects stays in the page**, unless the server that served the page says it takes it
  (SlicerWeb's own `dev` and `serve` do: `web/vite.xr.ts`). The address never names where anything
  is sent.
- **It is ignored by an application whose developer mode is unavailable**
  (`"developerMode": "unavailable"` in `application.json`, see [extensions.md](extensions.md)).
  Such an application has no `?debug`, without a separate build.

A new category follows the same rules: add its name to `DEBUG_CATEGORIES` in
`web/src/core/debug.ts`, ask `debugCategories().has("<name>")` where it is used, and add a row to
the table above.

## `xr`: the XR log

What goes wrong in a headset shows in no console you can read there. With `?debug=xr`, the XR
script (`web/xr/slicer-xr.js`) collects:

- the page's errors, warnings and unhandled promise rejections;
- its own `Slicer XR:` messages (entering and leaving a session, the panel, the controllers'
  buttons, rendering changes);
- how the page came to be loaded (`page opened (navigate | reload | back_forward)`, with the device
  memory and user agent), when Slicer is ready (with the JavaScript heap), and when the page closes.
  A `reload` that nobody asked for is the browser restarting a tab that crashed, out of memory for
  example. A page that ends without `page closing` did not end on its own.

These messages go to two places:

- **The page keeps them.** `slicerXR.debugLog()` returns the last 500 as `[{ time, level, text }]`,
  oldest first, whatever server the page came from. You can read them from a test, from remote
  DevTools, or from the page's console.
- **The server prints them,** if it takes them. Every second, the page sends them to `xr/log` of
  `python slicerweb.py dev` or `serve`, which prints them in its terminal as
  `[page <address>] ...`. Those servers announce it in a `Server-Timing: slicerweb-xr-log` header
  of the page. A published application's server (GitHub Pages, a site that embeds SlicerWeb) sends
  no such header, so nothing is sent there.

On startup the page says which of the two applies:
`Slicer XR: debug log on (?debug=xr): sent to this server's xr/log, ...` or
`... kept in the page (slicerXR.debugLog()); this server does not take it`.

Without `?debug=xr`, nothing is collected and the console is left as it is.

### Debugging an XR problem, step by step

1. Serve an application with the feature `webxr`, such as `examples/full`:
   `python slicerweb.py -C examples/full dev`. Keep the terminal in view: the page's log appears
   there.
2. Open the page in the headset with `?debug=xr` in the address (add `&sample=MRHead` to load data):
   - **USB:** with the Quest in developer mode, run `adb reverse tcp:<port> tcp:<port>`, then open
     `http://localhost:<port>/?debug=xr` in the Quest browser. You can also open it from the
     computer with
     `adb shell am start -a android.intent.action.VIEW -d "http://localhost:<port>/?debug=xr" com.oculus.browser`.
   - **Wi-Fi:** with `SW_HTTPS=1`, the server prints the address to open, `?debug=xr` included
     (see [webxr.md](webxr.md#serving-it-to-a-headset)).
3. Reproduce the problem, then read the `[page ...]` lines in the server's terminal. They are in the
   order they were sent, about a second behind.
4. When the page came from a server that does not take the log (a published application, or the
   SlicerHub site), read it from the page instead. Run `slicerXR.debugLog()` in its console, either
   through remote DevTools (`chrome://inspect` on the computer, with the headset on USB) or, in an
   automated session, through the Chrome DevTools Protocol. On a Quest, find the browser's DevTools
   socket with `adb shell cat /proc/net/unix | grep devtools_remote` and forward it with
   `adb forward tcp:9222 localabstract:<socket>`. (This route has not been tried with every Quest
   browser version.)
5. Without a headset, run the tests in `web/tests/xr/` against the mock WebXR
   ([webxr.md](webxr.md#tests)). `xr-log.mjs` checks the log itself, and `volume-rendering-xr.mjs`
   opens its page with `?debug=xr`.
