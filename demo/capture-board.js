var OUT = '__FRAMES_OUT__';
var PREFIX = '__PREFIX__';
var report = { frames: [], errors: [] };

async function wait(ms) {
  return new Promise(function (resolve) {
    eda.sys_Timer.setTimeoutTimer('fabgate-h-' + Math.random(), ms, resolve);
  });
}
function errText(e) {
  return String(e && e.message ? e.message : e);
}
async function waitProject() {
  for (var i = 0; i < 40; i++) {
    var cur = await eda.dmt_Project.getCurrentProjectInfo().catch(function () { return null; });
    var ok = await eda.dmt_Project.waitForReady().catch(function () { return false; });
    if (cur && ok) { return cur; }
    await wait(500);
  }
  return null;
}
async function repaint(tabId) {
  await eda.dmt_EditorControl.activateDocument(tabId).catch(function () { return false; });
  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(900);
}
async function shot(tabId, label) {
  try {
    var blob = await eda.dmt_EditorControl.getCurrentRenderedAreaImage(tabId);
    if (!blob) {
      report.errors.push('no image: ' + label);
      return;
    }
    var name = PREFIX + '-' + String(report.frames.length + 1).padStart(2, '0') + '.png';
    var saved = await eda.sys_FileSystem.saveFileToFileSystem(OUT + name, blob);
    report.frames.push({ file: name, label: label, size: blob.size, saved: saved });
  } catch (e) {
    report.errors.push(label + ': ' + errText(e));
  }
}

try {
  var cur = await waitProject();
  report.project = cur ? cur.friendlyName : null;

  var pages = await eda.dmt_Schematic.getAllSchematicPagesInfo();
  report.pageCount = pages ? pages.length : 0;
  for (var i = 0; i < (pages ? pages.length : 0); i++) {
    var p = pages[i];
    var tab = await eda.dmt_EditorControl.openDocument(p.uuid);
    var ready = await eda.dmt_EditorControl.waitForDocumentReady(tab, 30000);
    if (!ready) { report.errors.push('page not ready: ' + p.name); continue; }
    await repaint(tab);
    await shot(tab, '原理图 ' + p.name);
  }

  var pcbs = await eda.dmt_Pcb.getAllPcbsInfo();
  report.pcbCount = pcbs ? pcbs.length : 0;
  for (var j = 0; j < (pcbs ? pcbs.length : 0); j++) {
    var c = pcbs[j];
    var ptab = await eda.dmt_EditorControl.openDocument(c.uuid);
    var pready = await eda.dmt_EditorControl.waitForDocumentReady(ptab, 30000);
    if (!pready) { report.errors.push('pcb not ready: ' + c.name); continue; }
    await repaint(ptab);
    await shot(ptab, 'PCB ' + c.name);

    try {
      await eda.dmt_EditorControl.openPcb3DPreview(c.uuid);
      await eda.dmt_EditorControl.waitForDocumentReady(c.uuid, 20000);
      await wait(3500);
      await shot(c.uuid, '3D ' + c.name);
    } catch (e) {
      report.errors.push('3D ' + c.name + ': ' + errText(e));
    }
  }

  report.ok = report.errors.length === 0;
} catch (e) {
  report.errors.push(errText(e));
  report.ok = false;
}
return report;
