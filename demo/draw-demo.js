var report = { steps: [], errors: [] };
var PAUSE = 1400;

async function wait(ms) {
  return new Promise(function (resolve) {
    eda.sys_Timer.setTimeoutTimer('fabgate-d-' + Math.random(), ms, resolve);
  });
}
function errText(e) {
  return String(e && e.message ? e.message : e);
}

try {
  var schUuid = await eda.dmt_Schematic.createSchematic();
  report.steps.push('创建原理图');
  await eda.dmt_Project.waitForReady().catch(function () { return false; });

  var schInfo = await eda.dmt_Schematic.getSchematicInfo(schUuid);
  var pageUuid = schInfo && schInfo.page && schInfo.page.length ? schInfo.page[0].uuid : null;
  var tab = await eda.dmt_EditorControl.openDocument(pageUuid);
  var ready = await eda.dmt_EditorControl.waitForDocumentReady(tab, 30000);
  report.steps.push('激活原理图图页 ' + (ready ? 'ok' : 'fail'));
  await wait(1000);

  var devices = await eda.lib_Device.search('');
  var spots = [
    [2600, 3200], [3600, 3200], [4600, 3200],
    [2600, 2200], [3600, 2200], [4600, 2200],
    [3100, 1400], [4100, 1400]
  ];
  var placed = 0;
  for (var i = 0; i < spots.length; i++) {
    if (!devices || devices.length === 0) { break; }
    await eda.sch_PrimitiveComponent.create(devices[i % devices.length], spots[i][0], spots[i][1], undefined, 0, false, true, true);
    placed++;
    await wait(PAUSE);
  }
  report.steps.push('放置器件 ' + placed + ' 个');

  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(2000);

  var pcbUuid = await eda.dmt_Pcb.createPcb();
  await eda.dmt_Project.waitForReady().catch(function () { return false; });
  var ptab = await eda.dmt_EditorControl.openDocument(pcbUuid);
  var pready = await eda.dmt_EditorControl.waitForDocumentReady(ptab, 30000);
  report.steps.push('激活 PCB ' + (pready ? 'ok' : 'fail'));
  await wait(1000);

  var sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
  var spots2 = [[20000, 20000, 0], [26000, 20000, 0], [32000, 20000, 90], [20000, 26000, 0], [26000, 26000, 0]];
  for (var j = 0; j < spots2.length; j++) {
    if (!devices || devices.length === 0) { break; }
    var d = devices[j % devices.length];
    await eda.pcb_PrimitiveComponent.create({ libraryUuid: d.libraryUuid || sysLibUuid, uuid: d.uuid }, 1, spots2[j][0], spots2[j][1], spots2[j][2], false);
    await wait(PAUSE);
  }
  report.steps.push('PCB 放置器件');

  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(1500);

  await eda.dmt_EditorControl.openPcb3DPreview(pcbUuid).catch(function (e) {
    report.errors.push('3D: ' + errText(e));
  });
  await wait(4000);
  report.steps.push('3D 预览');
  report.ok = true;
} catch (e) {
  report.errors.push(errText(e));
  report.ok = false;
}
return report;
