const report = {};
try {
  const friendly = 'fabgate-probe-' + Date.now();
  report.friendly = friendly;

  const projectUuid = await eda.dmt_Project.createProject(
    friendly,
    undefined,
    undefined,
    undefined,
    'FabGate probe: export pipeline smoke test'
  );
  report.projectUuid = projectUuid;

  const ready = await eda.dmt_Project.waitForReady().catch(function (e) {
    return 'waitForReady failed: ' + e;
  });
  report.ready = ready;

  const schematicUuid = await eda.dmt_Schematic.createSchematic();
  report.schematicUuid = schematicUuid;
  await eda.dmt_Project.waitForReady().catch(function () {
    return false;
  });

  const schInfo = await eda.dmt_Schematic.getSchematicInfo(schematicUuid);
  report.schematicName = schInfo ? schInfo.name : null;
  report.parentBoardName = schInfo ? schInfo.parentBoardName : null;
  report.pages = schInfo && schInfo.page ? schInfo.page.map(function (p) { return p.name; }) : null;

  try {
    const currentPage = await eda.dmt_Schematic.getCurrentSchematicPageInfo();
    report.currentPageName = currentPage ? currentPage.name : null;
  } catch (e) {
    report.currentPageName = 'err: ' + (e && e.message ? e.message : e);
  }

  try {
    const currentInfo = await eda.dmt_Schematic.getCurrentSchematicInfo();
    report.currentSchematicName = currentInfo ? currentInfo.name : null;
  } catch (e) {
    report.currentSchematicName = 'err: ' + (e && e.message ? e.message : e);
  }
} catch (e) {
  report.fatal = String(e && e.message ? e.message : e);
}
return report;
