// The sequence browser widgets that modules put in their panels (qMRMLSequenceBrowserPlayWidget,
// qMRMLSequenceBrowserSeekWidget; SlicerHeart's SimplifiedViewer has them in its .ui file): their
// children have the names of the desktop widgets' (modules hide and restyle them by name), the
// buttons and the slider move through the items of the browser node, playing steps through them,
// and the widgets follow the node as it changes elsewhere.
// Usage: node tests/sequence-browser-widgets.mjs [url]
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173/";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
page.on("pageerror", (e) => console.log(`[pageerror] ${e}`));
let failures = 0;
const check = (what, got, expected) => {
  const ok = got === expected;
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}: ${got}${ok ? "" : ` (expected ${expected})`}`);
};
await page.goto(base + "?sample=");
await page.waitForFunction(() => window.slicerWeb?.store?.status === "ready", null, { timeout: 300000 });
const exec = (code) => page.evaluate((c) => window.slicerWeb.bridge.evalPython(c, "exec"), code);
const py = async (code) => String(await page.evaluate((c) => window.slicerWeb.bridge.evalPython(c, "eval"), code)).replace(/^'|'$/g, "");

// A sequence of five transforms, indexed by time, and its browser
await exec(`
import slicer, vtk
sequence = slicer.mrmlScene.AddNewNodeByClass("vtkMRMLSequenceNode", "Motion")
sequence.SetIndexName("time")
sequence.SetIndexUnit("s")
for i in range(5):
    transform = slicer.vtkMRMLLinearTransformNode()
    matrix = vtk.vtkMatrix4x4()
    matrix.SetElement(0, 3, 10.0 * i)
    transform.SetMatrixTransformToParent(matrix)
    sequence.SetDataNodeAtValue(transform, str(i * 0.5))
browserNode = slicer.mrmlScene.AddNewNodeByClass("vtkMRMLSequenceBrowserNode", "Motion browser")
browserNode.SetAndObserveMasterSequenceNodeID(sequence.GetID())
browserNode.SetSelectedItemNumber(0)
playWidget = slicer.qMRMLSequenceBrowserPlayWidget()
seekWidget = slicer.qMRMLSequenceBrowserSeekWidget()
playWidget.setMRMLSequenceBrowserNode(browserNode)
seekWidget.setMRMLSequenceBrowserNode(browserNode)
`);

check("the play widget's children have the desktop names",
  await py(`all(playWidget.findChild(cls, name) is not None for cls, name in (("QPushButton", "pushButton_VcrFirst"), ("QPushButton", "pushButton_VcrPrevious"),
     ("QPushButton", "pushButton_VcrPlayPause"), ("QPushButton", "pushButton_VcrNext"), ("QPushButton", "pushButton_VcrLast"), ("QPushButton", "pushButton_VcrLoop"),
     ("QDoubleSpinBox", "doubleSpinBox_VcrPlaybackRate"), ("QPushButton", "pushButton_VcrRecord"), ("QPushButton", "pushButton_Snapshot")))`), "True");
check("and so do the seek widget's", await py(`all(seekWidget.findChild(cls, name) is not None for cls, name in (("QLabel", "label_IndexName"), ("QSlider", "slider_IndexValue"), ("QLabel", "label_IndexValue"), ("QLabel", "label_IndexUnit")))`), "True");
check("the seek widget shows the index", await py(`"|".join([seekWidget.label_IndexName.text, seekWidget.label_IndexValue.text, seekWidget.label_IndexUnit.text])`), "time|0.0|s");

await exec("playWidget.pushButton_VcrNext.click()");
check("Next selects the next item", await py("browserNode.GetSelectedItemNumber()"), "1");
await exec("playWidget.pushButton_VcrLast.click()");
check("Last selects the last item", await py("browserNode.GetSelectedItemNumber()"), "4");
await exec("playWidget.pushButton_VcrPrevious.click()");
check("Previous selects the one before", await py("browserNode.GetSelectedItemNumber()"), "3");
await exec("playWidget.pushButton_VcrFirst.click()");
check("First selects the first item", await py("browserNode.GetSelectedItemNumber()"), "0");
check("the slider follows the node", await py("seekWidget.slider_IndexValue.value"), "0");

await exec("seekWidget.slider_IndexValue.setValue(2)");
check("moving the slider selects that item", await py("browserNode.GetSelectedItemNumber()"), "2");
check("and the index value shown follows", await py("seekWidget.label_IndexValue.text"), "1.0");
await exec("browserNode.SetSelectedItemNumber(4)");
check("the slider follows an item selected elsewhere", await py("seekWidget.slider_IndexValue.value"), "4");

await exec("playWidget.doubleSpinBox_VcrPlaybackRate.setValue(20)");
check("the playback rate is the node's", await py("browserNode.GetPlaybackRateFps()"), "20.0");
await exec("browserNode.SetPlaybackRateFps(5)");
check("and follows the node's", await py("playWidget.doubleSpinBox_VcrPlaybackRate.value"), "5.0");
await exec("playWidget.pushButton_VcrLoop.setChecked(True)");
check("Loop is the node's", await py("browserNode.GetPlaybackLooped()"), "True");

// (the items selected while it plays are noted as they come: looping, it may well be at the first one again when asked)
await exec(`
itemsPlayed = set()
playObserver = browserNode.AddObserver(vtk.vtkCommand.ModifiedEvent, lambda *args: itemsPlayed.add(browserNode.GetSelectedItemNumber()))
browserNode.SetSelectedItemNumber(0); playWidget.doubleSpinBox_VcrPlaybackRate.setValue(20); playWidget.pushButton_VcrPlayPause.setChecked(True)
`);
check("Play makes the node play", await py("browserNode.GetPlaybackActive()"), "True");
await page.waitForTimeout(1500);
check("and steps through the items", await py("sorted(itemsPlayed)"), "[0, 1, 2, 3, 4]");
await exec("browserNode.RemoveObserver(playObserver)");
await exec("playWidget.pushButton_VcrPlayPause.setChecked(False)");
const stoppedAt = await py("browserNode.GetSelectedItemNumber()");
await page.waitForTimeout(800);
check("Pause stops it", await py("browserNode.GetSelectedItemNumber()"), stoppedAt);
await exec("browserNode.SetPlaybackActive(True)");
check("the Play button follows the node", await py("playWidget.pushButton_VcrPlayPause.checked"), "True");
await exec("playWidget.pushButton_VcrPlayPause.setChecked(False)");

check("a widget without a node is disabled", await py("(lambda w: w.pushButton_VcrNext.isEnabled())(slicer.qMRMLSequenceBrowserPlayWidget())"), "False");
check("a hidden button is not visible to the widget", await py("(playWidget.pushButton_VcrRecord.hide(), playWidget.pushButton_VcrRecord.isVisibleTo(playWidget), playWidget.pushButton_VcrNext.isVisibleTo(playWidget))[1:]"), "(False, True)");

await browser.close();
console.log(failures ? `${failures} check(s) failed` : "all checks passed");
process.exit(failures ? 1 : 0);
