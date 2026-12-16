var OUT = '__FRAMES_OUT__';
var report = { frames: [], errors: [] };
var PAUSE = 900;

async function wait(ms) {
  return new Promise(function (resolve) {
    eda.sys_Timer.setTimeoutTimer('fabgate-f-' + Math.random(), ms, resolve);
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
async function shot(tabId, label) {
  try {
    var blob = await eda.dmt_EditorControl.getCurrentRenderedAreaImage(tabId);
    if (!blob) {
      report.errors.push('no image: ' + label);
      return;
    }
    var name = 'frame-' + String(report.frames.length + 1).padStart(2, '0') + '.png';
    var saved = await eda.sys_FileSystem.saveFileToFileSystem(OUT + name, blob);
    report.frames.push({ file: name, label: label, size: blob.size, saved: saved, mime: blob.type });
  } catch (e) {
    report.errors.push(label + ': ' + errText(e));
  }
}

try {
  var name = 'AI-555-呼吸灯-演示-' + Date.now();
  var uuid = await eda.dmt_Project.createProject(name, undefined, undefined, undefined, 'AI 驱动嘉立创EDA 绘制 555 呼吸灯');
  await waitProject();
  await eda.dmt_Project.openProject(uuid);
  await waitProject();

  var schUuid = await eda.dmt_Schematic.createSchematic();
  await eda.dmt_Project.waitForReady().catch(function () { return false; });
  var schInfo = await eda.dmt_Schematic.getSchematicInfo(schUuid);
  var pageUuid = schInfo && schInfo.page && schInfo.page.length ? schInfo.page[0].uuid : null;
  var tab = await eda.dmt_EditorControl.openDocument(pageUuid);
  await eda.dmt_EditorControl.waitForDocumentReady(tab, 30000);
  await wait(1200);
  await shot(tab, '新建原理图');

  var devices = await eda.lib_Device.search('');
  var spots = [
    [2600, 3200], [3600, 3200], [4600, 3200],
    [2600, 2200], [3600, 2200], [4600, 2200],
    [3100, 1400], [4100, 1400]
  ];
  for (var i = 0; i < spots.length; i++) {
    if (!devices || devices.length === 0) { break; }
    await eda.sch_PrimitiveComponent.create(devices[i % devices.length], spots[i][0], spots[i][1], undefined, 0, false, true, true);
    await wait(PAUSE);
    await shot(tab, '放置第 ' + (i + 1) + ' 个器件');
  }

  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(1200);
  await shot(tab, '原理图全览');

  var pcbUuid = await eda.dmt_Pcb.createPcb();
  await eda.dmt_Project.waitForReady().catch(function () { return false; });
  var ptab = await eda.dmt_EditorControl.openDocument(pcbUuid);
  await eda.dmt_EditorControl.waitForDocumentReady(ptab, 30000);
  await wait(1200);
  await shot(ptab, '新建 PCB');

  var sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
  var spots2 = [[20000, 20000, 0], [26000, 20000, 0], [32000, 20000, 90], [20000, 26000, 0], [26000, 26000, 0]];
  for (var j = 0; j < spots2.length; j++) {
    if (!devices || devices.length === 0) { break; }
    var d = devices[j % devices.length];
    await eda.pcb_PrimitiveComponent.create({ libraryUuid: d.libraryUuid || sysLibUuid, uuid: d.uuid }, 1, spots2[j][0], spots2[j][1], spots2[j][2], false);
    await wait(PAUSE);
    await shot(ptab, 'PCB 放置第 ' + (j + 1) + ' 个器件');
  }

  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(1500);
  await shot(ptab, 'PCB 全览');

  try {
    var tab3d = await eda.dmt_EditorControl.openPcb3DPreview(pcbUuid);
    await eda.dmt_EditorControl.waitForDocumentReady(tab3d, 30000);
    await wait(4000);
    await shot(tab3d, '3D 预览');
  } catch (e) {
    report.errors.push('3D: ' + errText(e));
  }

  report.projectName = name;
  report.ok = report.errors.length === 0;
} catch (e) {
  report.errors.push(errText(e));
  report.ok = false;
}
return report;
