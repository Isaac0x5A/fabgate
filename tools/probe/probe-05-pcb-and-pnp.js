const report = {};
const OUT_DIR = 'C:\\Users\\MR\\fabgate\\out\\probe\\';

function safeString(e) {
  return String(e && e.message ? e.message : e);
}

try {
  const pcbUuid = await eda.dmt_Pcb.createPcb();
  report.pcbUuid = pcbUuid;
  await eda.dmt_Project.waitForReady().catch(function () { return false; });

  const pcbInfo = await eda.dmt_Pcb.getPcbInfo(pcbUuid);
  report.pcbName = pcbInfo ? pcbInfo.name : null;
  report.parentBoardName = pcbInfo ? pcbInfo.parentBoardName : null;

  const tabId = await eda.dmt_EditorControl.openDocument(pcbUuid);
  report.tabId = tabId;
  report.docReady = await eda.dmt_EditorControl.waitForDocumentReady(tabId, 30000);

  const sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
  report.sysLibUuid = sysLibUuid;

  const devices = await eda.lib_Device.search('');
  report.deviceCount = devices ? devices.length : 0;

  const placed = [];
  const spots = [[20000, 20000, 0], [30000, 20000, 90]];
  for (let i = 0; i < spots.length; i++) {
    const d = devices[i % devices.length];
    const ref = { libraryUuid: d.libraryUuid || sysLibUuid, uuid: d.uuid };
    const c = await eda.pcb_PrimitiveComponent.create(ref, 1, spots[i][0], spots[i][1], spots[i][2], false);
    placed.push({
      designator: c ? c.getState_Designator() : null,
      footprint: c ? c.getState_Footprint() : null,
      x: c ? c.getState_X() : null,
      y: c ? c.getState_Y() : null,
      rotation: c ? c.getState_Rotation() : null
    });
  }
  report.placed = placed;

  const pnp = await eda.pcb_ManufactureData.getPickAndPlaceFile('fabgate-probe-pnp', 'csv', 'mm');
  report.pnpName = pnp ? pnp.name : null;
  report.pnpSize = pnp ? pnp.size : null;
  report.pnpMime = pnp ? pnp.type : null;
  if (pnp) {
    report.pnpSaved = await eda.sys_FileSystem.saveFileToFileSystem(OUT_DIR + 'pnp.csv', pnp);
  }
} catch (e) {
  report.fatal = safeString(e);
}
return report;
