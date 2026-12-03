// SlicerHeart's Simplified Viewer in the page: the module makes an interface of its own out of the application,
// through the main window (slicerweb/qtcompat/mainwindow.py; tests/main-window.mjs checks that by itself). This runs
// the module's own tests - the same ones that run in desktop Slicer (SimplifiedViewerTest) - and checks what the
// page shows of the module: its buttons over the views and in each view, without the application's toolbar and
// panels, and all of those back in the full interface.
// Usage: node tests/simplified-viewer.mjs [url] [screenshot.png]   (an application with the SlicerHeart and Sandbox extensions)
import { chromium } from "playwright-core";

const base = process.argv[2] && !process.argv[2].endsWith(".png") ? process.argv[2] : "http://localhost:5173/";
const shot = process.argv.find((a) => a.endsWith(".png"));
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const errors = [];
page.on("pageerror", (e) => { errors.push(String(e)); console.log("[pageerror] " + String(e).slice(0, 600)); });
page.on("console", (m) => { if (m.type() === "error" && !/GL Driver|favicon|Failed to load resource/.test(m.text())) { errors.push(m.text()); console.log("[error] " + m.text().slice(0, 1200)); } });
page.on("dialog", (d) => { console.log("[dialog] " + d.message().slice(0, 300)); d.dismiss(); });
let failures = 0;
const check = (what, got, expected) => {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${JSON.stringify(got)}${ok ? "" : ` (expected ${JSON.stringify(expected)})`}`);
};

await page.goto(`${base}?sample=MRHead&extensions=SlicerHeart,Sandbox&module=SimplifiedViewer`);
await page.waitForFunction(() => window.slicerWeb?.store?.status === "ready" && window.slicerWeb.store.activeModule === "SimplifiedViewer",
  null, { timeout: 600000, polling: 1000 });
await page.waitForTimeout(5000);
const pyJson = async (code) => {
  const b64 = String(await page.evaluate((c) => window.slicerWeb.bridge.evalPython(`__import__('base64').b64encode(__import__('json').dumps(${c}).encode()).decode()`, "eval"), code)).replace(/^'|'$/g, "");
  return JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
};
const exec = async (code) => { await page.evaluate((c) => window.slicerWeb.bridge.evalPython(c, "exec"), code); await page.waitForTimeout(1500); };
const shown = () => page.evaluate(() => ({
  toolbar: !!document.querySelector("header"),
  panels: document.querySelectorAll("aside > .sw-panel-scroll").length,
  buttonsOverTheViews: document.querySelectorAll("[data-name='mainWindowCentralWidget'] [data-name='buttonWidget'] sw-button").length > 0
    && document.querySelector("[data-name='mainWindowCentralWidget'] [data-name='buttonWidget']").getBoundingClientRect().height > 0,
  viewsWithButtons: [...document.querySelectorAll("[data-view-overlay]")].filter((e) => e.querySelector("[data-name='viewOverlayWidget'] sw-button")?.getBoundingClientRect().height > 0).length,
  viewControllers: document.querySelectorAll("[data-name='viewMenu']").length,
}));

check("the module's setup went through", await pyJson(`getattr(slicer.app.moduleManager().module("SimplifiedViewer"), "_setupError", None)`), null);
await exec(`
import slicer
simplifiedViewer = slicer.modules.simplifiedviewer.widgetRepresentation().self()
slicer.app.layoutManager().setLayout(slicer.vtkMRMLLayoutNode.SlicerLayoutFourUpView)
simplifiedViewer.setFull3DSlicerInterfaceVisible(False)
`);
await page.waitForTimeout(2500);
check("the simplified interface: the module's buttons over the views and in each of the four views, nothing of the application's",
  await shown(), { toolbar: false, panels: 0, buttonsOverTheViews: true, viewsWithButtons: 4, viewControllers: 0 });
if (shot) await page.screenshot({ path: shot });
await exec("simplifiedViewer.measurementsToggleButton.click()");
check("its measurements panel is the module panel, opened beside the views", (await shown()).panels, 1);
await exec("simplifiedViewer.measurementsToggleButton.click()");
await exec("simplifiedViewer.setFull3DSlicerInterfaceVisible(True)");
check("the full interface: the application's toolbar, panels and view controllers, without the module's buttons",
  await shown(), { toolbar: true, panels: 2, buttonsOverTheViews: false, viewsWithButtons: 0, viewControllers: 4 });
check("with the module's two layout buttons showing their icons",
  await page.evaluate(() => ["conventionalViewButton", "fourUpViewButton"].map((name) => (document.querySelector(`[data-name='${name}'] img`)?.src ?? "").slice(0, 14))),
  ["data:image/png", "data:image/png"]);

// The module's own tests, as "Reload and Test" runs them in desktop Slicer
await page.evaluate(() => window.slicerWeb.bridge.evalPython(`
import traceback
def _run_simplified_viewer_tests():
    try:
        import SimplifiedViewer
        tester = SimplifiedViewer.SimplifiedViewerTest()
        tester.messageDelay = 20
        tester.runTest()
        return {"passed": True}
    except Exception:
        return {"passed": False, "error": traceback.format_exc()}
`, "exec"));
const result = await pyJson("_run_simplified_viewer_tests()").catch((e) => ({ passed: false, error: String(e) }));
if (result.error) console.log(String(result.error).slice(0, 3000));
check("the module's own tests pass (SimplifiedViewerTest)", result.passed, true);
check("without errors on the page", errors.length, 0);

console.log(failures ? `${failures} check(s) failed` : "all checks passed");
await browser.close();
process.exit(failures ? 1 : 0);
