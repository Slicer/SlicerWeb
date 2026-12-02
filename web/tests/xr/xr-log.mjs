// The page's log goes only to a server that takes it. SlicerWeb's own servers (dev, serve) say so in a
// Server-Timing header of the page (slicerweb-xr-log), and the XR script sends its messages to xr/log.
// A published application's server (GitHub Pages, a site that embeds SlicerWeb) has no xr/log and sends
// no such header: the same page, with the header taken out of its response, sends nothing.
//
// Usage: node tests/xr/xr-log.mjs [url]  (an application with the feature webxr, examples/full: python slicerweb.py dev)
import { chromium } from "playwright-core";

const url = process.argv[2] ?? "http://localhost:5173/?sample=";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed = true;
};

/** Open the page (without the server's Server-Timing header, if asked), wait until Slicer is ready
 *  and the log's second has passed, and tell what was sent to xr/log. */
async function open({ asPublished }) {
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
  const sent = [];
  page.on("request", (r) => {
    if (r.url().split("?")[0].endsWith("/xr/log")) sent.push(r.postData() ?? "");
  });
  await page.goto(url);
  await page.waitForFunction(() => window.slicerWeb?.store?.status === "ready" && window.slicerXR, null, { timeout: 300000 });
  await page.waitForTimeout(2500);
  const timing = await page.evaluate(() => performance.getEntriesByType("navigation")[0].serverTiming.map((m) => m.name));
  await page.context().close();
  return { sent, timing };
}

const served = await open({ asPublished: false });
check(served.timing.includes("slicerweb-xr-log"), "SlicerWeb's server says that it takes the log (Server-Timing)");
check(served.sent.some((body) => /Slicer XR: page opened/.test(body)) && served.sent.some((body) => /Slicer XR: Slicer is ready/.test(body)),
  "its page sends its messages to xr/log");

const published = await open({ asPublished: true });
check(!published.timing.includes("slicerweb-xr-log"), "without the header, the page is as a published application's");
check(published.sent.length === 0, `such a page sends nothing to xr/log (sent: ${published.sent.length})`);

await browser.close();
process.exit(failed ? 1 : 0);
