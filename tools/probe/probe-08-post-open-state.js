const report = {};
function errText(e) {
  return String(e && e.message ? e.message : e);
}

try {
  const cur = await eda.dmt_Project.getCurrentProjectInfo();
  report.currentProject = cur ? { uuid: cur.uuid, name: cur.friendlyName } : null;
} catch (e) {
  report.currentProjectError = errText(e);
}

try {
  report.allProjectUuids = await eda.dmt_Project.getAllProjectsUuid();
} catch (e) {
  report.allProjectUuidsError = errText(e);
}

try {
  report.waitForReady = await eda.dmt_Project.waitForReady();
} catch (e) {
  report.waitForReadyError = errText(e);
}

try {
  const schs = await eda.dmt_Schematic.getAllSchematicsInfo();
  report.schematics = schs ? schs.map(function (s) {
    return { uuid: s.uuid, name: s.name, parentBoardName: s.parentBoardName, pages: s.page ? s.page.length : null };
  }) : null;
} catch (e) {
  report.schematicsError = errText(e);
}

try {
  const pages = await eda.dmt_Schematic.getAllSchematicPagesInfo();
  report.pages = pages ? pages.map(function (p) {
    return { uuid: p.uuid, name: p.name };
  }) : null;
} catch (e) {
  report.pagesError = errText(e);
}

try {
  const pcbs = await eda.dmt_Pcb.getAllPcbsInfo();
  report.pcbs = pcbs ? pcbs.map(function (p) {
    return { uuid: p.uuid, name: p.name };
  }) : null;
} catch (e) {
  report.pcbsError = errText(e);
}

return report;
