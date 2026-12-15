const report = {};
const OUT_DIR = 'C:\\Users\\MR\\fabgate\\out\\probe\\';
const PAGE_UUID = '8c55d9a006aeda4c';

function safeString(e) {
  return String(e && e.message ? e.message : e);
}

try {
  const tabId = await eda.dmt_EditorControl.openDocument(PAGE_UUID);
  report.tabId = tabId;
  report.docReady = await eda.dmt_EditorControl.waitForDocumentReady(tabId, 30000);

  const raw = await eda.sch_Netlist.getNetlist();
  report.rawType = typeof raw;
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  report.rawLength = text ? text.length : 0;

  if (!text) {
    throw new Error('netlist string is empty');
  }

  const obj = JSON.parse(text);
  report.topKeys = Object.keys(obj);
  report.version = obj.version;
  report.projectId = obj.projectId;

  const comps = obj.components || {};
  const ids = Object.keys(comps);
  report.componentCount = ids.length;

  const pick = function (props) {
    if (!props) { return null; }
    return {
      Designator: props['Designator'],
      Footprint: props['Footprint'],
      AddIntoBom: props['Add into BOM'],
      ConvertToPcb: props['Convert to PCB'],
      ManufacturerPart: props['Manufacturer Part'],
      SupplierPart: props['Supplier Part'],
      SupplierFootprint: props['Supplier Footprint']
    };
  };
  report.components = ids.map(function (id, i) {
    return i < 3 ? pick(comps[id].props) : null;
  }).filter(function (x) { return !!x; });

  const others = Object.keys(obj).filter(function (k) {
    return k !== 'components' && k !== 'version' && k !== 'projectId';
  });
  report.otherTopSections = others;
  for (let i = 0; i < others.length; i++) {
    const k = others[i];
    const v = obj[k];
    if (Array.isArray(v)) {
      report[k + '_count'] = v.length;
      report[k + '_sample'] = v.length ? JSON.stringify(v[0]).slice(0, 300) : null;
    } else if (v && typeof v === 'object') {
      const subIds = Object.keys(v);
      report[k + '_count'] = subIds.length;
      report[k + '_sampleKey'] = subIds.length ? subIds[0] : null;
      report[k + '_sample'] = subIds.length ? JSON.stringify(v[subIds[0]]).slice(0, 300) : null;
    } else {
      report[k + '_value'] = v;
    }
  }

  const bom = await eda.sch_ManufactureData.getBomFile('fabgate-probe-bom2', 'csv');
  report.bom2Name = bom ? bom.name : null;
  report.bom2Size = bom ? bom.size : null;
  if (bom) {
    report.bom2Saved = await eda.sys_FileSystem.saveFileToFileSystem(OUT_DIR + 'bom2.csv', bom);
  }
} catch (e) {
  report.fatal = safeString(e);
}
return report;
