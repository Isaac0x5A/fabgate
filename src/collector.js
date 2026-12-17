var FABGATE_OUT = "__FABGATE_OUT__";
var report = { ok: false, boms: [], pnps: [], netlists: [], pages: [], pcbs: [], outlines: [], components: [], errors: [] };
var MIL_TO_MM = 0.0254;

function errText(e) {
  return String(e && e.message ? e.message : e);
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

function addPt(pts, x, y) {
  if (typeof x === 'number' && isFinite(x) && typeof y === 'number' && isFinite(y)) {
    pts.push([x, y]);
  }
}

// 板框层（layer 11）图元 → 外接矩形（单位：mm，与 PnP 导出口径一致：内部坐标 × 0.0254）。
async function readBoardOutlineBounds() {
  var pts = [];
  var count = 0;
  try {
    var pls = await eda.pcb_PrimitivePolyline.getAll();
    for (var pi = 0; pi < (pls || []).length; pi++) {
      var pl = pls[pi];
      if (!pl || pl.layer !== 11) { continue; }
      count += 1;
      var src = null;
      try { src = pl.polygon && pl.polygon.getSource ? pl.polygon.getSource() : null; } catch (eS) { src = null; }
      if (src && src.length) {
        for (var si = 0; si < src.length; si++) {
          if (typeof src[si] === 'number' && si + 1 < src.length && typeof src[si + 1] === 'number') {
            addPt(pts, src[si], src[si + 1]);
            si += 1;
          }
        }
      }
    }
  } catch (eP) { report.errors.push('板框折线读取失败: ' + errText(eP)); }

  try {
    var lns = await eda.pcb_PrimitiveLine.getAll();
    for (var li = 0; li < (lns || []).length; li++) {
      var ln = lns[li];
      if (!ln || ln.layer !== 11) { continue; }
      count += 1;
      addPt(pts, ln.startX, ln.startY);
      addPt(pts, ln.endX, ln.endY);
    }
  } catch (eL) { report.errors.push('板框线段读取失败: ' + errText(eL)); }

  try {
    var arcs = await eda.pcb_PrimitiveArc.getAll();
    for (var ai = 0; ai < (arcs || []).length; ai++) {
      var ar = arcs[ai];
      if (!ar || ar.layer !== 11) { continue; }
      count += 1;
      addPt(pts, ar.startX, ar.startY);
      addPt(pts, ar.endX, ar.endY);
      if (typeof ar.arcCenterX === 'number' && typeof ar.arcCenterY === 'number' && typeof ar.radius === 'number') {
        addPt(pts, ar.arcCenterX - ar.radius, ar.arcCenterY - ar.radius);
        addPt(pts, ar.arcCenterX + ar.radius, ar.arcCenterY + ar.radius);
      }
    }
  } catch (eA) {
    // 旧版本无 pcb_PrimitiveArc API：仅当同时没有折线/线段时才提示
    if (count === 0) { report.errors.push('板框圆弧读取失败: ' + errText(eA)); }
  }

  if (pts.length === 0) { return null; }
  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (var k = 0; k < pts.length; k++) {
    if (pts[k][0] < minX) { minX = pts[k][0]; }
    if (pts[k][0] > maxX) { maxX = pts[k][0]; }
    if (pts[k][1] < minY) { minY = pts[k][1]; }
    if (pts[k][1] > maxY) { maxY = pts[k][1]; }
  }
  return {
    minX: round4(minX * MIL_TO_MM), minY: round4(minY * MIL_TO_MM),
    maxX: round4(maxX * MIL_TO_MM), maxY: round4(maxY * MIL_TO_MM),
    units: 'mm', primitives: count
  };
}

try {
  var ready = false;
  for (var attempt = 0; attempt < 40; attempt++) {
    var cur = await eda.dmt_Project.getCurrentProjectInfo().catch(function () { return null; });
    var treeReady = await eda.dmt_Project.waitForReady().catch(function () { return false; });
    if (cur && treeReady) {
      report.projectUuid = cur.uuid;
      report.projectName = cur.friendlyName;
      ready = true;
      break;
    }
    await new Promise(function (resolve) {
      eda.sys_Timer.setTimeoutTimer('fabgate-wait-' + Math.random(), 500, resolve);
    });
  }

  if (!ready) {
    report.errors.push('工程未在超时时间内就绪（open 后工程树需要数秒加载）');
    return report;
  }

  var pages = await eda.dmt_Schematic.getAllSchematicPagesInfo();
  report.pages = pages ? pages.map(function (p) {
    return { uuid: p.uuid, name: p.name };
  }) : [];

  for (var i = 0; i < report.pages.length; i++) {
    var page = report.pages[i];
    try {
      var tab = await eda.dmt_EditorControl.openDocument(page.uuid);
      var pageReady = await eda.dmt_EditorControl.waitForDocumentReady(tab, 30000);
      if (!pageReady) {
        report.errors.push('图页未就绪: ' + page.name);
        continue;
      }

      var netText = await eda.sch_Netlist.getNetlist();
      report.netlists.push({
        page: page.name,
        uuid: page.uuid,
        text: typeof netText === 'string' ? netText : JSON.stringify(netText)
      });

      var bom = await eda.sch_ManufactureData.getBomFile('fabgate_bom_' + (i + 1), 'csv');
      if (bom) {
        var bomPath = FABGATE_OUT + 'bom_page' + (i + 1) + '.csv';
        var bomSaved = await eda.sys_FileSystem.saveFileToFileSystem(bomPath, bom);
        report.boms.push({ page: page.name, path: bomPath, saved: bomSaved, size: bom.size });
      } else {
        report.errors.push('BOM 未生成: ' + page.name);
      }
    } catch (e) {
      report.errors.push('图页 ' + page.name + ': ' + errText(e));
    }
  }

  var pcbs = await eda.dmt_Pcb.getAllPcbsInfo();
  report.pcbs = pcbs ? pcbs.map(function (p) {
    return { uuid: p.uuid, name: p.name };
  }) : [];

  for (var j = 0; j < report.pcbs.length; j++) {
    var pcb = report.pcbs[j];
    try {
      var ptab = await eda.dmt_EditorControl.openDocument(pcb.uuid);
      var pcbReady = await eda.dmt_EditorControl.waitForDocumentReady(ptab, 30000);
      if (!pcbReady) {
        report.errors.push('PCB 未就绪: ' + pcb.name);
        continue;
      }
      var pnp = await eda.pcb_ManufactureData.getPickAndPlaceFile('fabgate_pnp_' + (j + 1), 'csv', 'mm');
      if (pnp) {
        var pnpPath = FABGATE_OUT + 'pnp_pcb' + (j + 1) + '.csv';
        var pnpSaved = await eda.sys_FileSystem.saveFileToFileSystem(pnpPath, pnp);
        report.pnps.push({ pcb: pcb.name, path: pnpPath, saved: pnpSaved, size: pnp.size });
      } else {
        report.errors.push('坐标文件未生成: ' + pcb.name);
      }

      try {
        await new Promise(function (resolve) {
          eda.sys_Timer.setTimeoutTimer('fabgate-settle-' + Math.random(), 600, resolve);
        });
        var bounds = await readBoardOutlineBounds();
        if (bounds) {
          bounds.pcb = pcb.name;
          bounds.source = 'layer11';
          report.outlines.push(bounds);
        }
      } catch (eO) {
        report.errors.push('板框采集失败 ' + pcb.name + ': ' + errText(eO));
      }

      try {
        var comps = await eda.pcb_PrimitiveComponent.getAll();
        for (var ci = 0; ci < (comps || []).length; ci++) {
          var comp = comps[ci];
          if (!comp || !comp.designator) { continue; }
          var fp = comp.footprint && typeof comp.footprint === 'object' ? comp.footprint : {};
          report.components.push({
            pcb: pcb.name,
            designator: comp.designator,
            footprint: fp.name || '',
            footprintUuid: fp.uuid || '',
            layer: comp.layer === 1 ? 'T' : (comp.layer === 2 ? 'B' : String(comp.layer)),
            x: typeof comp.x === 'number' ? round4(comp.x * MIL_TO_MM) : null,
            y: typeof comp.y === 'number' ? round4(comp.y * MIL_TO_MM) : null,
            rotation: typeof comp.rotation === 'number' ? Math.round(comp.rotation * 100) / 100 : null
          });
        }
      } catch (eC) {
        report.errors.push('元件清单采集失败 ' + pcb.name + ': ' + errText(eC));
      }
    } catch (e2) {
      report.errors.push('PCB ' + pcb.name + ': ' + errText(e2));
    }
  }

  report.ok = report.errors.length === 0;
} catch (e3) {
  report.errors.push('fatal: ' + errText(e3));
}

return report;