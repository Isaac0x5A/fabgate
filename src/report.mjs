const ICON = { ERROR: '[x]', WARN: '[!]', INFO: '[ ]', SKIPPED: '[~]' };
export const SCHEMA_VERSION = '1.1';
export const TOOL_VERSION = '0.2.0';

function verdictOf(result) {
  if (result.verdict) { return result.verdict; }
  if (result.summary.ERROR > 0) { return 'FAIL'; }
  if (result.summary.SKIPPED > 0) { return 'INCOMPLETE'; }
  return 'PASS';
}

export function formatReport(result, meta) {
  const lines = [];
  lines.push('');
  lines.push('FabGate 发板前闸门 — 三件套一致性核验');
  lines.push('='.repeat(46));
  lines.push(`工程      ${meta.projectName || '(未命名)'}`);
  lines.push(`BOM       ${meta.bomFiles.length} 份`);
  lines.push(`坐标文件  ${meta.pnpFiles.length} 份`);
  lines.push(`网表      ${meta.netPages.length} 页`);
  lines.push('');

  const order = ['V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
  const sorted = result.issues.slice().sort((a, b) => {
    const ai = order.indexOf(a.check);
    const bi = order.indexOf(b.check);
    if (ai !== bi) { return ai - bi; }
    const rank = { ERROR: 0, WARN: 1, SKIPPED: 2, INFO: 3 };
    return rank[a.severity] - rank[b.severity];
  });

  for (const it of sorted) {
    lines.push(`${ICON[it.severity] || '[?]'} ${it.check}  ${it.message}`);
    if (it.detail) {
      for (const line of formatDetail(it.detail)) {
        lines.push(`        ${line}`);
      }
    }
  }

  lines.push('');
  lines.push('-'.repeat(46));
  const s = result.summary;
  lines.push(`错误 ${s.ERROR} · 警告 ${s.WARN} · 提示 ${s.INFO} · 跳过 ${s.SKIPPED || 0}`);
  const verdict = verdictOf(result);
  if (verdict === 'FAIL') {
    lines.push('结论：不可发板，请先处理上述错误');
  } else if (verdict === 'INCOMPLETE') {
    lines.push('结论：核验未完成（INCOMPLETE）—— 有检查因缺少输入被跳过，不能当作通过');
  } else {
    lines.push('结论：三件套自洽，可以发板');
  }

  for (const w of meta.warnings || []) {
    lines.push(`提示：${w}`);
  }

  lines.push('');
  return lines.join('\n');
}

function formatDetail(detail) {
  const out = [];
  if (Array.isArray(detail.designators)) {
    const list = detail.designators.slice(0, 20).map((d) => (typeof d === 'string' ? d : d.ref));
    out.push(list.join(', ') + (detail.designators.length > 20 ? ` … 共 ${detail.designators.length} 个` : ''));
    return out;
  }
  if (Array.isArray(detail.bomOnly) || Array.isArray(detail.pnpOnly)) {
    if (detail.bomOnly && detail.bomOnly.length > 0) { out.push(`仅在 BOM: ${detail.bomOnly.slice(0, 20).join(', ')}`); }
    if (detail.pnpOnly && detail.pnpOnly.length > 0) { out.push(`仅在坐标: ${detail.pnpOnly.slice(0, 20).join(', ')}`); }
    return out;
  }
  if (Array.isArray(detail.mismatches)) {
    for (const m of detail.mismatches.slice(0, 20)) {
      out.push(`${m.ref}: 期望${m.expected}（${m.intent}）`);
    }
    return out;
  }
  if (Array.isArray(detail.netDiffs)) {
    for (const d of detail.netDiffs.slice(0, 20)) {
      out.push(`${d.ref}: BOM=${d.bom} / 网表uuid=${d.netlistUuid} / PCB=${d.pcbFootprint}(${d.pcbUuid})`);
    }
    return out;
  }
  if (Array.isArray(detail.qtyRows)) {
    for (const d of detail.qtyRows.slice(0, 20)) {
      out.push(`${d.designators}: Quantity=${d.quantity}，位号个数=${d.count}（${d.source}）`);
    }
    return out;
  }
  if (Array.isArray(detail.diffs)) {
    for (const d of detail.diffs.slice(0, 20)) {
      if (d.bom !== undefined) {
        out.push(`${d.ref}: BOM=${d.bom} / 坐标=${d.pnp}`);
      } else {
        out.push(`${d.part}: BOM=${d.bomCount} / 坐标=${d.pnpCount}`);
      }
    }
    return out;
  }
  if (Array.isArray(detail.badCoords)) {
    for (const d of detail.badCoords.slice(0, 20)) {
      out.push(`${d.ref}: X=${d.rawX} Y=${d.rawY} 无法解析为数字`);
    }
    return out;
  }
  if (Array.isArray(detail.items)) {
    for (const d of detail.items.slice(0, 20)) {
      if (d.rule) {
        out.push(`${d.ref}: 角度 ${d.angle}°（${d.rule} 期望 ${d.allowed.join('/')}）`);
      } else if (d.x !== undefined) {
        out.push(`${d.ref}: (${d.x.toFixed(2)}, ${d.y.toFixed(2)}) mm 在板框外`);
      } else {
        out.push(`${d.ref}: ${d.reason}（原值 ${d.raw}）`);
      }
    }
    if (Array.isArray(detail.outlines) && detail.outlines.length > 0) {
      const o = detail.outlines[0];
      out.push(`板框范围: X ${o.minX}..${o.maxX} mm, Y ${o.minY}..${o.maxY} mm（余量 ${detail.margin || 0} mm）`);
    }
    return out;
  }
  if (Array.isArray(detail.conflicts)) {
    for (const d of detail.conflicts.slice(0, 20)) {
      out.push(`${d.ref}: ${d.a.part}(${d.a.footprint}) ≠ ${d.b.part}(${d.b.footprint})`);
    }
    return out;
  }
  if (Array.isArray(detail.notes)) {
    for (const n of detail.notes.slice(0, 20)) {
      out.push(n);
    }
    return out;
  }
  return out;
}

export function toJson(result, model, meta) {
  return JSON.stringify({
    schemaVersion: SCHEMA_VERSION,
    toolVersion: TOOL_VERSION,
    generatedAt: new Date().toISOString(),
    verdict: verdictOf(result),
    project: meta.projectName,
    sources: {
      bom: meta.bomFiles,
      pnp: meta.pnpFiles,
      netPages: meta.netPages
    },
    counts: {
      bomRows: model.bom.entries.length,
      pnpRows: model.pnp.entries.length,
      netComponents: model.netlist.components.length
    },
    summary: result.summary,
    ...(result.boards ? { boards: result.boards } : {}),
    issues: result.issues
  }, null, 2);
}