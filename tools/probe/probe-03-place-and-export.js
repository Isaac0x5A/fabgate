const report = {};
const OUT_DIR = 'C:\\Users\\MR\\fabgate\\out\\probe\\';
const PAGE_UUID = '8c55d9a006aeda4c';

function safeString(e) {
  return String(e && e.message ? e.message : e);
}

try {
  report.projectsPaths = await eda.sys_FileSystem.getProjectsPaths().catch(function (e) {
    return 'err: ' + safeString(e);
  });

  const tabId = await eda.dmt_EditorControl.openDocument(PAGE_UUID);
  report.tabId = tabId;
  report.docReady = await eda.dmt_EditorControl.waitForDocumentReady(tabId, 30000);

  const devices = await eda.lib_Device.search('');
  report.deviceCount = devices ? devices.length : 0;
  if (!devices || devices.length === 0) {
    throw new Error('no devices found in library search');
  }

  const placed = [];
  const offsets = [[3000, 3000], [4000, 3000]];
  for (let i = 0; i < offsets.length; i++) {
    const comp = await eda.sch_PrimitiveComponent.create(
      devices[i % devices.length],
      offsets[i][0],
      offsets[i][1],
      undefined,
      0,
      false,
      true,
      true
    );
    placed.push({
      primitiveId: comp ? comp.getState_PrimitiveId() : null,
      designator: comp ? comp.getState_Designator() : null,
      name: comp ? comp.getState_Name() : null,
      addIntoBom: comp ? comp.getState_AddIntoBom() : null,
      addIntoPcb: comp ? comp.getState_AddIntoPcb() : null
    });
  }
  report.placed = placed;

  const bomFile = await eda.sch_ManufactureData.getBomFile('fabgate-probe-bom', 'csv');
  report.bomName = bomFile ? bomFile.name : null;
  report.bomSize = bomFile ? bomFile.size : null;
  if (bomFile) {
    report.bomSaved = await eda.sys_FileSystem.saveFileToFileSystem(OUT_DIR + 'bom.csv', bomFile);
  }

  let netType = 'JLCEDA_PRO';
  let netFile = null;
  try {
    netFile = await eda.sch_ManufactureData.getNetlistFile('fabgate-probe-net', netType);
  } catch (e1) {
    report.netlistFirstTry = safeString(e1);
    netType = 'Protel2';
    netFile = await eda.sch_ManufactureData.getNetlistFile('fabgate-probe-net', netType);
  }
  report.netlistType = netType;
  report.netName = netFile ? netFile.name : null;
  report.netSize = netFile ? netFile.size : null;
  if (netFile) {
    report.netSaved = await eda.sys_FileSystem.saveFileToFileSystem(OUT_DIR + 'netlist.txt', netFile);
  }
} catch (e) {
  report.fatal = safeString(e);
}
return report;
