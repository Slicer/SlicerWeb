// The XR log (docs/debugging.md): asked for with ?debug=xr in the address, and only then collected.
// It is kept in the page (slicerXR.debugLog()) and sent to xr/log only of a server that takes it:
// SlicerWeb's own servers (dev, serve) say so in a Server-Timing header of the page (slicerweb-xr-log).
// A published application's server (GitHub Pages, a site that embeds SlicerWeb) has no xr/log and
// sends no such header: the same page, with the header taken out of its response, sends nothing.
// An application whose developer mode is unavailable ignores ?debug.
//
// Usage: node tests/xr/xr-log.mjs [url]  (an application with the feature webxr, examples/full: python slicerweb.py dev)
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/?sample=";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed = true;
};
const withDebug = (debug) => {
  const u = new URL(base);
  u.searchParams.delete("debug");
  if (debug !== undefined) u.searchParams.set("debug", debug);
  return u.href;
};

/** Open the page (without the server's Server-Timing header, or with developer mode unavailable, if
 *  asked), wait until Slicer is ready and the log's second has passed, and tell what was sent to
 *  xr/log and what the page kept. */
async function open(url, { asPublished = false, developerModeUnavailable = false } = {}) {
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
  page.on("pageerror", (e) => console.log(`[pageerror] ${e}`));
  if (asPublished) {
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback();
      const response = await route.fetch();
      const headers = { ...response.headers() };
      delete headers["server-timing"];
      await route.fulfill({ response, headers });
    });
  }
  if (developerModeUnavailable) {
    await page.route("**/wheels/application.json", async (route) => {
      const response = await route.fetch();
      const config = response.ok() ? await response.json() : {};
      config.features = { ...config.features, developerMode: "unavailable" };
      await route.fulfill({ response, status: 200, body: JSON.stringify(config), headers: { ...response.headers(), "content-type": "application/json" } });
    });
  }
  const sent = [];
  page.on("request", (r) => {
    if (r.url().split("?")[0].endsWith("/xr/log")) sent.push(r.postData() ?? "");
  });
  await page.goto(url);
  await page.waitForFunction(() => window.slicerWeb?.store?.status === "ready" && window.slicerXR, null, { timeout: 300000 });
  await page.waitForTimeout(2500);
  const timing = await page.evaluate(() => performance.getEntriesByType("navigation")[0].serverTiming.map((m) => m.name));
  const kept = await page.evaluate(() => window.slicerXR.debugLog().map((entry) => entry.text));
  await page.context().close();
  return { sent, timing, kept };
}

const plain = await open(withDebug());
check(plain.sent.length === 0 && plain.kept.length === 0, `without ?debug, nothing is collected or sent (sent: ${plain.sent.length}, kept: ${plain.kept.length})`);

const served = await open(withDebug("xr"));
check(served.timing.includes("slicerweb-xr-log"), "SlicerWeb's server says that it takes the log (Server-Timing)");
check(served.sent.some((body) => /Slicer XR: page opened/.test(body)) && served.sent.some((body) => /Slicer XR: Slicer is ready/.test(body)),
  "with ?debug=xr, its page sends its messages to xr/log");
check(served.kept.some((text) => /Slicer XR: page opened/.test(text)), "and keeps them in the page (slicerXR.debugLog())");

const published = await open(withDebug("io,xr"), { asPublished: true });
check(!published.timing.includes("slicerweb-xr-log"), "without the header, the page is as a published application's");
check(published.sent.length === 0, `such a page sends nothing to xr/log, even with ?debug=io,xr (sent: ${published.sent.length})`);
check(published.kept.some((text) => /Slicer XR: page opened/.test(text)), "but keeps its log in the page (slicerXR.debugLog())");

const locked = await open(withDebug("xr"), { developerModeUnavailable: true });
check(locked.sent.length === 0 && locked.kept.length === 0,
  `with developer mode unavailable, ?debug=xr does nothing (sent: ${locked.sent.length}, kept: ${locked.kept.length})`);

await browser.close();
process.exit(failed ? 1 : 0);
