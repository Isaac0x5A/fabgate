var report = {};
async function wait(ms) {
  return new Promise(function (resolve) {
    eda.sys_Timer.setTimeoutTimer('fabgate-c-' + Math.random(), ms, resolve);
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
  var name = 'AI-555-呼吸灯-演示';
  var uuid = await eda.dmt_Project.createProject(name, undefined, undefined, undefined, 'AI 驱动嘉立创EDA 绘制 555 呼吸灯');
  report.projectUuid = uuid;
  await waitProject();
  report.opened = await eda.dmt_Project.openProject(uuid);
  var cur = await waitProject();
  report.projectName = cur ? cur.friendlyName : null;
} catch (e) {
  report.error = String(e && e.message ? e.message : e);
}
return report;
