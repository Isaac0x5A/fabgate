const report = {};
const args = (typeof __CLI__ !== 'undefined' && __CLI__.args) ? __CLI__.args : {};
try {
  const projectUuid = args.projectUuid || 'ed74598d4b8903c32b7e2e764771732e2694e1d0805e820a5bc8097d78b9fc4c';
  report.opened = await eda.dmt_Project.openProject(projectUuid);
  report.ready = await eda.dmt_Project.waitForReady().catch(function (e) {
    return 'waitForReady failed: ' + e;
  });

  const current = await eda.dmt_Project.getCurrentProjectInfo();
  report.currentProject = current ? current.friendlyName : null;

  const schUuid = await eda.dmt_Schematic.createSchematic();
  report.schematicUuid = schUuid;

  await eda.dmt_Project.waitForReady().catch(function () {
    return false;
  });

  const schInfo = await eda.dmt_Schematic.getSchematicInfo(schUuid);
  report.schematicName = schInfo ? schInfo.name : null;
  report.parentBoardName = schInfo ? schInfo.parentBoardName : null;
  report.pages = schInfo && schInfo.page ? schInfo.page.map(function (p) {
    return { name: p.name, uuid: p.uuid, docType: p.docType };
  }) : null;
} catch (e) {
  report.fatal = String(e && e.message ? e.message : e);
}
return report;
