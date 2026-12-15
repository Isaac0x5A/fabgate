const report = {};
const OUT_DIR = 'C:\\Users\\MR\\fabgate\\out\\probe\\';

function safeString(e) {
  return String(e && e.message ? e.message : e);
}

const types = ['JLCEDA_PRO', 'EASYEDA_PRO', 'Protel2', 'PADS', 'ALLEGRO', 'DISA'];
report.attempts = [];
for (let i = 0; i < types.length; i++) {
  const t = types[i];
  try {
    const f = await eda.sch_ManufactureData.getNetlistFile('fabgate-net-' + t, t);
    const rec = {
      type: t,
      name: f ? f.name : null,
      size: f ? f.size : null,
      mime: f ? f.type : null
    };
    if (f) {
      rec.saved = await eda.sys_FileSystem.saveFileToFileSystem(OUT_DIR + 'net-' + t + '.txt', f);
    }
    report.attempts.push(rec);
    if (f) { break; }
  } catch (e) {
    report.attempts.push({ type: t, error: safeString(e) });
  }
}

try {
  const canvasNet = await eda.sch_Netlist.getNetlist();
  report.canvasNetSummary = canvasNet ? {
    keys: Object.keys(canvasNet),
    netCount: canvasNet.net ? canvasNet.net.length : null,
    jsonPreview: JSON.stringify(canvasNet).slice(0, 1200)
  } : null;
} catch (e) {
  report.canvasNetError = safeString(e);
}
return report;
