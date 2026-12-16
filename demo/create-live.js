var report = {};
async function wait(ms) {
  return new Promise(function (resolve) {
    eda.sys_Timer.setTimeoutTimer('fabgate-j-' + Math.random(), ms, resolve);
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
  var stamp = Date.now();
  var name = 'AI-555-Live-' + stamp;
  var uuid = await eda.dmt_Project.createProject(name, undefined, undefined, undefined, 'AI 实时绘制演示');
  report.projectUuid = uuid;
  report.projectName = name;
  await waitProject();
  await eda.dmt_Project.openProject(uuid);
  await waitProject();
} catch (e) {
  report.error = String(e && e.message ? e.message : e);
}
return report;
