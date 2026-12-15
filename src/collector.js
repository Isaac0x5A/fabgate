var FABGATE_OUT = "__FABGATE_OUT__";
var report = { ok: false, boms: [], pnps: [], netlists: [], pages: [], pcbs: [], errors: [] };

function errText(e) {
  return String(e && e.message ? e.message : e);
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
      var ready = await eda.dmt_EditorControl.waitForDocumentReady(tab, 30000);
      if (!ready) {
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
      var pready = await eda.dmt_EditorControl.waitForDocumentReady(ptab, 30000);
      if (!pready) {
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
    } catch (e2) {
      report.errors.push('PCB ' + pcb.name + ': ' + errText(e2));
    }
  }

  report.ok = report.errors.length === 0;
} catch (e3) {
  report.errors.push('fatal: ' + errText(e3));
}

return report;
