var report = { steps: [], errors: [] };
var PAUSE = 1200;

function errText(e) {
  return String(e && e.message ? e.message : e);
}

async function wait(ms) {
  return new Promise(function (resolve) {
    eda.sys_Timer.setTimeoutTimer('fabgate-demo-' + Math.random(), ms, resolve);
  });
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

try {
  var name = 'AI-555-Demo-' + Date.now();
  var projectUuid = await eda.dmt_Project.createProject(
    name, undefined, undefined, undefined, 'AI 驱动嘉立创EDA 绘制 555 呼吸灯'
  );
  report.steps.push('新建工程 ' + name);
  await waitProject();

  var opened = await eda.dmt_Project.openProject(projectUuid);
  var cur = await waitProject();
  report.projectName = cur ? cur.friendlyName : null;
  report.steps.push('打开工程 ' + (opened ? 'ok' : 'fail'));

  var schUuid = await eda.dmt_Schematic.createSchematic();
  report.steps.push('创建原理图 ' + schUuid);
  await eda.dmt_Project.waitForReady().catch(function () { return false; });

  var schInfo = await eda.dmt_Schematic.getSchematicInfo(schUuid);
  var pageUuid = schInfo && schInfo.page && schInfo.page.length ? schInfo.page[0].uuid : null;
  report.pageUuid = pageUuid;

  var tab = await eda.dmt_EditorControl.openDocument(pageUuid);
  var ready = await eda.dmt_EditorControl.waitForDocumentReady(tab, 30000);
  report.steps.push('激活图页 ' + (ready ? 'ok' : 'fail'));
  await wait(800);

  var devices = await eda.lib_Device.search('');
  report.deviceCount = devices ? devices.length : 0;

  var spots = [
    [2600, 3200], [3600, 3200], [4600, 3200],
    [2600, 2200], [3600, 2200], [4600, 2200],
    [3100, 1400], [4100, 1400]
  ];
  var placed = 0;
  for (var i = 0; i < spots.length; i++) {
    if (!devices || devices.length === 0) { break; }
    var d = devices[i % devices.length];
    await eda.sch_PrimitiveComponent.create(d, spots[i][0], spots[i][1], undefined, 0, false, true, true);
    placed++;
    await wait(PAUSE);
  }
  report.steps.push('放置器件 ' + placed + ' 个');

  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(1500);

  var pcbUuid = await eda.dmt_Pcb.createPcb();
  report.steps.push('创建 PCB ' + pcbUuid);
  await eda.dmt_Project.waitForReady().catch(function () { return false; });

  var ptab = await eda.dmt_EditorControl.openDocument(pcbUuid);
  var pready = await eda.dmt_EditorControl.waitForDocumentReady(ptab, 30000);
  report.steps.push('激活 PCB ' + (pready ? 'ok' : 'fail'));
  await wait(800);

  var sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
  var spots2 = [[20000, 20000, 0], [26000, 20000, 0], [32000, 20000, 90], [20000, 26000, 0], [26000, 26000, 0]];
  var placed2 = 0;
  for (var j = 0; j < spots2.length; j++) {
    if (!devices || devices.length === 0) { break; }
    var dj = devices[j % devices.length];
    var ref = { libraryUuid: dj.libraryUuid || sysLibUuid, uuid: dj.uuid };
    await eda.pcb_PrimitiveComponent.create(ref, 1, spots2[j][0], spots2[j][1], spots2[j][2], false);
    placed2++;
    await wait(PAUSE);
  }
  report.steps.push('PCB 放置器件 ' + placed2 + ' 个');

  await eda.dmt_EditorControl.zoomToAllPrimitives().catch(function () { return false; });
  await wait(1200);

  await eda.dmt_EditorControl.openPcb3DPreview(pcbUuid).catch(function (e) {
    report.errors.push('3D 预览: ' + errText(e));
  });
  await wait(2500);
  report.steps.push('打开 3D 预览');

  report.ok = report.errors.length === 0;
} catch (e) {
  report.errors.push(errText(e));
  report.ok = false;
}

return report;
