// A CLI module of an extension: Decimation of SurfaceToolbox, built from the extension's own C++ as a
// library (cmake/SlicerWebMacroBuildCLI.cmake) and loaded by the application. It is offered as a
// module with the title, category and parameters of its XML description; slicer.cli.run() runs its
// C++ (not the Python stand-in that an application without the extension has); from its panel it
// runs in a worker; and its three methods, one of which only the C++ has (FastQuadric), all reduce
// a model.
// Usage: node tests/extension-cli-modules.mjs [url]   (an application with the SurfaceToolbox extension: examples/full)
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
page.on("pageerror", (e) => console.log("[pageerror] " + String(e).slice(0, 300)));
page.on("console", (m) => { if (m.type() === "error" && !/favicon|Failed to load resource|GL Driver/.test(m.text())) console.log("[error] " + m.text().slice(0, 400)); });
const fail = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail === undefined ? "" : ": " + detail}`);
  if (!ok) fail.push(name);
};
const value = (expr) => page.evaluate((c) => window.slicerWeb.bridge.evalPython(c, "eval"), expr);
const text = async (expr) => String(await value(expr)).replace(/^['"]|['"]$/g, "");
const exec = (code) => page.evaluate((c) => window.slicerWeb.bridge.evalPython(c, "exec"), code);
const call = (method, args) => page.evaluate(([m, a]) => window.slicerWeb.bridge.call(m, a), [method, args]);

await page.goto(base + "?sample=&extensions=SurfaceToolbox");
await page.waitForFunction(() => window.slicerWeb?.bridge && document.querySelector("canvas"), null, { timeout: 300000 });
// the extension is installed at startup: wait until its modules are there
await page.waitForFunction(async () => {
  const names = String(await window.slicerWeb.bridge.evalPython("','.join(slicer.app.moduleManager().loadedModulesNames())", "eval"));
  return /SurfaceToolbox/.test(names) && /Decimation/.test(names);
}, null, { timeout: 600000, polling: 2000 }).catch(() => {});

// ---------------------------------------------------------------- the module is there, as its own C++
check("the extension's CLI module is loaded from its library",
  (await text(`slicer.vtkSlicerWebCLIModule.GetModuleNames()`)).split(";").includes("Decimation"),
  await text(`slicer.vtkSlicerWebCLIModule.GetModuleNames()`));
const modules = await call("getModules", []);
const decimation = (modules ?? []).find((m) => m.name === "Decimation");
check("it is offered as a module, with the title and category of its XML description",
  decimation?.kind === "cli" && decimation?.title === "Decimation" && /Surface Models/.test((decimation?.categories ?? []).join()),
  JSON.stringify(decimation));
const description = await call("cliModuleDescription", ["Decimation"]);
const parameters = description.groups.flatMap((g) => g.parameters);
check("with its parameters", ["inputModel", "outputModel", "reductionFactor", "method", "aggressiveness"].every((n) => parameters.some((p) => p.name === n)),
  parameters.map((p) => p.name).join(" "));
check("and the methods it has", JSON.stringify(parameters.find((p) => p.name === "method")?.elements), '["FastQuadric","Quadric","DecimatePro"]');

// ---------------------------------------------------------------- slicer.cli.run runs the C++
await exec(`
import slicer, vtk
import slicerweb.cli_modules as cli_modules
source = vtk.vtkSphereSource(); source.SetRadius(30); source.SetThetaResolution(80); source.SetPhiResolution(80); source.Update()
sphere = slicer.modules.models.logic().AddModel(source.GetOutput()); sphere.SetName("Sphere")
standInCalls = []
standIn = cli_modules._IMPLEMENTATIONS["decimation"]
cli_modules._IMPLEMENTATIONS["decimation"] = lambda parameters: (standInCalls.append(1), standIn(parameters))[1]
def decimate(method, factor=0.8):
    output = slicer.mrmlScene.AddNewNodeByClass("vtkMRMLModelNode", "Decimated " + method)
    node = slicer.cli.runSync(slicer.modules.decimation, None, {"inputModel": sphere, "outputModel": output, "reductionFactor": factor, "method": method})
    result = (node.GetStatusString(), sphere.GetPolyData().GetNumberOfPolys(), output.GetPolyData().GetNumberOfPolys() if output.GetPolyData() else 0)
    slicer.mrmlScene.RemoveNode(node)
    return result
`);
const triangles = Number(await text(`sphere.GetPolyData().GetNumberOfPolys()`));
for (const method of ["FastQuadric", "Quadric", "DecimatePro"]) {
  const [status, before, after] = JSON.parse(await text(`__import__("json").dumps(decimate("${method}"))`));
  check(`slicer.cli.runSync with ${method} completes`, status === "Completed", status);
  check(`and leaves about a fifth of the triangles`, before === triangles && after > 0.1 * triangles && after < 0.35 * triangles, `${before} -> ${after}`);
}
check("it was the module's own C++ that ran, not the Python stand-in", await text(`str(len(standInCalls))`), "0");

// ---------------------------------------------------------------- from the panel, in a worker
await page.evaluate(() => {
  window.cliEvents = [];
  window.slicerWeb.bridge.events.on("cli-module", (e) => window.cliEvents.push(e));
});
const sphereId = await text(`sphere.GetID()`);
const started = await call("runCliModule", ["Decimation", { inputModel: sphereId, outputModel: null, reductionFactor: "0.5", method: "FastQuadric", lossless: false, verbose: false, boundaryDeletion: true, aggressiveness: "7.0" }]);
check("run from the panel it goes to a worker, with the model it will fill", started.worker === true && !!started.outputs.outputModel, JSON.stringify(started));
await page.waitForFunction(() => window.cliEvents.some((e) => ["finished", "failed"].includes(e.state)), null, { timeout: 300000 }).catch(() => {});
const events = await page.evaluate(() => window.cliEvents);
check("the worker says when it is done", events.some((e) => e.state === "finished"), JSON.stringify(events[events.length - 1]).slice(0, 300));
const halved = Number(await text(`(lambda n: n.GetPolyData().GetNumberOfPolys() if n and n.GetPolyData() else 0)(slicer.mrmlScene.GetNodeByID("${started.outputs.outputModel}"))`));
check("and the model it made has about half of the triangles", halved > 0.4 * triangles && halved < 0.6 * triangles, `${triangles} -> ${halved}`);
check("still without the Python stand-in", await text(`str(len(standInCalls))`), "0");

// ---------------------------------------------------------------- the panel
if (await page.getByPlaceholder("Search modules").count() === 0) {
  await page.locator("[data-name='moduleTitle']").click();
  await page.waitForTimeout(300);
}
await page.getByPlaceholder("Search modules").fill("Decimation");
await page.waitForTimeout(500);
check("the module finder lists it", await page.getByRole("option", { name: /Decimation/ }).count() > 0 || await page.getByText("Decimation", { exact: true }).count() > 0);

console.log(fail.length ? `${fail.length} check(s) failed` : "all checks passed");
await browser.close();
process.exit(fail.length ? 1 : 0);
