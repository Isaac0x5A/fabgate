var report = { steps: [], errors: [] };

async function wait(ms) {
  return new Promise(function (resolve) {
    eda.sys_Timer.setTimeoutTimer('fabgate-k-' + Math.random(), ms, resolve);
  });
}
function errText(e) {
  return String(e && e.message ? e.message : e);
}
async function pageOf(schUuid) {
  for (var i = 0; i < 30; i++) {
    var info = await eda.dmt_Schematic.getSchematicInfo(schUuid).catch(function () { return null; });
    if (info && info.page && info.page.length > 0) { return info.page[0].uuid; }
    await wait(500);
  }
  return null;
}
async function openAndReady(uuid) {
  for (var i = 0; i < 20; i++) {
    var tab = await eda.dmt_EditorControl.openDocument(uuid).catch(function () { return null; });
    if (tab) {
      var ok = await eda.dmt_EditorControl.waitForDocumentReady(tab, 20000).catch(function () { return false; });
      if (ok) { return tab; }
    }
    await wait(600);
  }
  return null;
}

try {
  var schUuid = await eda.dmt_Schematic.createSchematic();
  report.steps.push('createSchematic ' + schUuid);
  var pageUuid = await pageOf(schUuid);
  if (!pageUuid) { throw new Error('原理图图页未生成'); }
  report.steps.push('page ' + pageUuid);

  var tab = await openAndReady(pageUuid);
  if (!tab) { throw new Error('图页未就绪'); }
  report.steps.push('激活原理图');
  await wait(1200);

  var devices = await eda.lib_Device.search('');
  var spots = [[2600, 3200], [3600, 3200], [4600, 3200], [2600, 2200], [3600, 2200], [4600, 2200]];
  var placed = 0;
  for (var i = 0; i < spots.length; i++) {
    if (!devices || devices.length === 0) { break; }
    await eda.sch_PrimitiveComponent.create(devices[i % devices.length], spots[i][0], spots[i][1], undefined, 0, false, true, true);
    placed++;
    await wait(1500);
  }
  report.steps.push('放置器件 ' + placed + ' 个');
  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(1200);

  var pcbUuid = await eda.dmt_Pcb.createPcb();
  report.steps.push('createPcb ' + pcbUuid);
  var ptab = await openAndReady(pcbUuid);
  if (!ptab) { throw new Error('PCB 未就绪'); }
  report.steps.push('激活 PCB');
  await wait(1200);

  var sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
  var spots2 = [[20000, 20000, 0], [26000, 20000, 0], [32000, 20000, 90], [20000, 26000, 0]];
  var placed2 = 0;
  for (var j = 0; j < spots2.length; j++) {
    if (!devices || devices.length === 0) { break; }
    var d = devices[j % devices.length];
    await eda.pcb_PrimitiveComponent.create({ libraryUuid: d.libraryUuid || sysLibUuid, uuid: d.uuid }, 1, spots2[j][0], spots2[j][1], spots2[j][2], false);
    placed2++;
    await wait(1500);
  }
  report.steps.push('PCB 放置器件 ' + placed2 + ' 个');
  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(1500);

  report.ok = true;
} catch (e) {
  report.errors.push(errText(e));
  report.ok = false;
}
return report;
