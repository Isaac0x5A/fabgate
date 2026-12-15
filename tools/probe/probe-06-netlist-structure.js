const report = {};
const raw = await eda.sch_Netlist.getNetlist();
const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
report.rawType = typeof raw;
report.rawLength = text.length;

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
    Device: props['Device'],
    ManufacturerPart: props['Manufacturer Part'],
    SupplierPart: props['Supplier Part'],
    SupplierFootprint: props['Supplier Footprint']
  };
};

report.firstComponentId = ids.length ? ids[0] : null;
report.firstComponentPropKeys = ids.length ? Object.keys(comps[ids[0]].props || {}) : null;
report.firstComponent = ids.length ? pick(comps[ids[0]].props) : null;

const otherKeys = Object.keys(obj).filter(function (k) {
  return k !== 'components' && k !== 'version' && k !== 'projectId';
});
report.otherTopSections = otherKeys;

for (let i = 0; i < otherKeys.length; i++) {
  const k = otherKeys[i];
  const v = obj[k];
  if (Array.isArray(v)) {
    report[k + '_count'] = v.length;
    report[k + '_sample'] = v.length ? JSON.stringify(v[0]).slice(0, 400) : null;
  } else if (v && typeof v === 'object') {
    report[k + '_keys'] = Object.keys(v).slice(0, 12);
  } else {
    report[k] = v;
  }
}
return report;
