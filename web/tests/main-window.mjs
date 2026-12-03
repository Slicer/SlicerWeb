// The main window that a module finds in Python (slicer.util.mainWindow(), slicerweb/qtcompat/mainwindow.py):
// hiding its toolbars, menu bar and module panel hides those of the page; a widget that is a child of its central
// widget is laid over the views where the module puts it, at the size it gives it, and hears of resizes through
// an event filter; a view of the layout is a widget too, which a module puts its own widgets in and whose
// controller bar it hides; a button shows its menu; the application's palette colors the widgets laid over the views.
// (SlicerHeart's SimplifiedViewer makes its own interface of the application with these.)
// Usage: node tests/main-window.mjs [url]
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
page.on("pageerror", (e) => console.log(`[pageerror] ${e}`));
page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource|GL Driver/.test(m.text())) console.log("[error] " + m.text().slice(0, 400)); });
let failures = 0;
const check = (what, got, expected) => {
  const ok = JSON.stringify(got) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${JSON.stringify(got)}${ok ? "" : ` (expected ${JSON.stringify(expected)})`}`);
};
await page.goto(base + "?sample=");
await page.waitForFunction(() => window.slicerWeb?.store?.status === "ready" && document.querySelector("#slicer-view-Red"), null, { timeout: 300000 });
await page.waitForTimeout(2000);
const exec = async (code) => { await page.evaluate((c) => window.slicerWeb.bridge.evalPython(c, "exec"), code); await page.waitForTimeout(400); };
const py = async (code) => String(await page.evaluate((c) => window.slicerWeb.bridge.evalPython(c, "eval"), code)).replace(/^'|'$/g, "");
const shown = () => page.evaluate(() => ({
  toolbar: !!document.querySelector("header"),
  panels: document.querySelectorAll("aside > .sw-panel-scroll").length,   // the Data panel and the module panel
  moduleTitle: !!document.querySelector("[data-name='moduleTitle']"),
}));
const rect = (selector, within) => page.evaluate(([s, w]) => {
  const e = document.querySelector(s), o = w ? document.querySelector(w).getBoundingClientRect() : { left: 0, top: 0 };
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return [Math.round(r.left - o.left), Math.round(r.top - o.top), Math.round(r.width), Math.round(r.height)];
}, [selector, within ?? null]);

// ---------------------------------------------------------------- the window and its parts
await exec(`
import slicer, qt
mainWindow = slicer.util.mainWindow()
dock = mainWindow.findChildren("QDockWidget", "PanelDockWidget")[0]
`);
check("slicer.util.mainWindow() is the main window", await py("mainWindow.objectName"), "qSlicerMainWindow");
check("with the parts a module looks for by name", await py(`[bool(slicer.util.findChildren(mainWindow, name=n)) for n in ("LogoLabel", "ModulePanel", "PanelDockWidget", "DataProbeCollapsibleWidget")]`), "[True, True, True, True]");
check("its size is the page's", await py("(mainWindow.size.width(), mainWindow.size.height())"), "(1400, 900)");
check("the page shows its toolbar and both panels at first", await shown(), { toolbar: true, panels: 2, moduleTitle: true });

await exec("slicer.util.setToolbarsVisible(False); slicer.util.setMenuBarsVisible(False)");
check("without toolbars and menu bar the page has no toolbar and no Data panel", await shown(), { toolbar: false, panels: 1, moduleTitle: true });
await exec("slicer.util.setModulePanelTitleVisible(False)");
check("the module panel is there without its title bar", await shown(), { toolbar: false, panels: 1, moduleTitle: false });
await exec("dock.visible = False");
check("and gone when its dock widget is hidden", await shown(), { toolbar: false, panels: 0, moduleTitle: false });
check("the views then have the whole page", (await rect("[data-name='viewportGrid']")).slice(2), [1400, 900]);
await exec("dock.visible = True; slicer.util.setModulePanelTitleVisible(True); slicer.util.setToolbarsVisible(True); slicer.util.setMenuBarsVisible(True)");
check("shown again, the page is as it was", await shown(), { toolbar: true, panels: 2, moduleTitle: true });

// ---------------------------------------------------------------- widgets laid over the views
await exec(`
class Recorder(qt.QObject):
    def __init__(self):
        super().__init__()
        self.resizes = 0
    def eventFilter(self, obj, event):
        if event.type() == qt.QEvent.Resize:
            self.resizes += 1
        return False

central = mainWindow.centralWidget()
recorder = Recorder()
central.installEventFilter(recorder)
bar = qt.QWidget(central)
bar.setObjectName("testBar")
bar.setLayout(qt.QHBoxLayout())
bar.layout().setSpacing(3)
chosen = []
first = qt.QToolButton()
first.setObjectName("testFirst")
first.connect("clicked()", lambda: chosen.append("first"))
withMenu = qt.QToolButton()
withMenu.setObjectName("testWithMenu")
menu = qt.QMenu()
plain = qt.QAction("Plain action")
plain.connect("triggered()", lambda: chosen.append("plain"))
checkable = qt.QAction("Checkable action")
checkable.setCheckable(True)
hidden = qt.QAction("Hidden action")
hidden.setVisible(False)
for action in (plain, checkable, hidden):
    menu.addAction(action)
withMenu.setMenu(menu)
withMenu.setPopupMode(qt.QToolButton.InstantPopup)
for button in (first, withMenu):
    button.setFixedSize(40, 40)
    bar.layout().addWidget(button)
bar.setFixedSize(83, 40)
bar.move(10, 20)
bar.show()
`);
check("a child of the central widget is over the views, where it was moved to, at its fixed size",
  await rect("[data-name='testBar']", "[data-name='mainWindowCentralWidget']"), [10, 20, 83, 40]);
check("its buttons have their fixed size, in a row with the spacing asked for",
  [await rect("[data-name='testFirst']", "[data-name='testBar']"), await rect("[data-name='testWithMenu']", "[data-name='testBar']")], [[0, 0, 40, 40], [43, 0, 40, 40]]);
check("the widget says where it is and how large", await py("(bar.pos.x(), bar.pos.y(), bar.rect.width(), bar.rect.height(), bar.rect.topRight().x())"), "(10, 20, 83, 40, 82)");
await page.locator("[data-name='testFirst'] button").click();
check("a button over the views is clicked", await py("chosen"), "['first']");
const before = Number(await py("recorder.resizes"));
await page.setViewportSize({ width: 1200, height: 800 });
await page.waitForTimeout(800);
check("an event filter of the central widget hears of its resize", Number(await py("recorder.resizes")) > before, true);
await page.setViewportSize({ width: 1400, height: 900 });
await page.waitForTimeout(500);

// a button's menu
await page.locator("[data-name='testWithMenu'] button").click();
await page.waitForTimeout(300);
check("a button with a menu shows its visible actions", await page.locator(".sw-qmenu-popup .sw-qmenu-item").allTextContents(), ["Plain action", "Checkable action"]);
await page.locator(".sw-qmenu-popup .sw-qmenu-item", { hasText: "Checkable action" }).click();
await page.waitForTimeout(300);
check("choosing a checkable action checks it, and puts the menu away", [await py("checkable.checked"), await page.locator(".sw-qmenu-popup").count()], ["True", 0]);
await page.locator("[data-name='testWithMenu'] button").click();
await page.waitForTimeout(300);
check("which the menu then shows", await page.locator(".sw-qmenu-popup .sw-qmenu-item").allTextContents(), ["Plain action", "✓ Checkable action"]);
await page.locator(".sw-qmenu-popup .sw-qmenu-item", { hasText: "Plain action" }).click();
await page.waitForTimeout(300);
check("choosing an action triggers it; the button itself is not clicked", await py("chosen"), "['first', 'plain']");

// the application's palette, and an icon made of a picture
await exec(`
palette = qt.QPalette()
palette.setColor(qt.QPalette.Button, qt.QColor("#3c94b4"))
slicer.app.setPalette(palette)
pixmap = qt.QPixmap(24, 24)
loaded = pixmap.loadFromData(b"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><circle cx='12' cy='12' r='8' fill='#ffffff'/></svg>")
first.setIcon(qt.QIcon(pixmap.scaledToHeight(20, qt.Qt.SmoothTransformation)))
first.setIconSize(qt.QSize(20, 20))
`);
const look = () => page.evaluate(() => {
  const button = document.querySelector("[data-name='testFirst'] button");
  return { background: getComputedStyle(button).backgroundColor, icon: (button.querySelector("img")?.src ?? "").slice(0, 18), iconWidth: button.querySelector("img")?.width ?? 0 };
});
check("the buttons over the views have the palette's button color, and the icon a module made from a picture",
  [await py("(loaded, slicer.app.palette().color(qt.QPalette.Button).name())"), await look()],
  ["(True, '#3c94b4')", { background: "rgb(60, 148, 180)", icon: "data:image/svg+xml", iconWidth: 20 }]);
await exec("slicer.app.setPalette(qt.QPalette())");
check("without a palette they have the page's colors again", (await look()).background !== "rgb(60, 148, 180)", true);

// ---------------------------------------------------------------- the views
await exec(`
layoutManager = slicer.app.layoutManager()
layoutManager.setLayout(slicer.vtkMRMLLayoutNode.SlicerLayoutFourUpView)
`);
await page.waitForTimeout(2500);
await exec(`
viewWidgets = layoutManager.viewWidgets()
red = layoutManager.sliceWidget("Red")
threeD = layoutManager.threeDWidget(0)
mine = qt.QWidget(red.sliceView())
mine.setObjectName("testInView")
mine.setFixedSize(30, 30)
mine.move(5, 7)
mine.show()
`);
check("the layout's views are widgets, slice and 3D ones told apart",
  await py("(len(viewWidgets), isinstance(red, slicer.qMRMLSliceWidget), isinstance(red, slicer.qMRMLThreeDWidget), isinstance(threeD, slicer.qMRMLThreeDWidget), isinstance(threeD, slicer.qMRMLSliceWidget))"),
  "(4, True, False, True, False)");
check("a child of a view is laid over that view", await rect("[data-name='testInView']", "[data-view-overlay='Red']"), [5, 7, 30, 30]);
check("and is found from the view's widget by its name", await py(`red.findChild(qt.QWidget, "testInView") is mine`), "True");
const controllers = () => page.locator("[data-name='viewMenu']").count();
const all = await controllers();
await exec("red.sliceController().setVisible(False); threeD.threeDController().setVisible(False)");
check("hiding the controllers of two views takes their controller bars away", all - await controllers(), 2);
await exec("red.sliceController().setVisible(True); threeD.threeDController().setVisible(True)");
check("and showing them brings the bars back", await controllers(), all);

console.log(failures ? `${failures} check(s) failed` : "all checks passed");
await browser.close();
process.exit(failures ? 1 : 0);
