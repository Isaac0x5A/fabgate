const ICON = { ERROR: '[x]', WARN: '[!]', INFO: '[ ]' };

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
    const rank = { ERROR: 0, WARN: 1, INFO: 2 };
    return rank[a.severity] - rank[b.severity];
  });

  for (const it of sorted) {
    lines.push(`${ICON[it.severity]} ${it.check}  ${it.message}`);
    if (it.detail) {
      for (const line of formatDetail(it.detail)) {
        lines.push(`        ${line}`);
      }
    }
  }

  lines.push('');
  lines.push('-'.repeat(46));
  const s = result.summary;
  lines.push(`错误 ${s.ERROR} · 警告 ${s.WARN} · 提示 ${s.INFO}`);

  const hasError = s.ERROR > 0;
  lines.push(hasError ? '结论：不可发板，请先处理上述错误' : '结论：三件套自洽，可以发板');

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
  if (Array.isArray(detail.mismatches)) {
    for (const m of detail.mismatches.slice(0, 20)) {
      out.push(`${m.ref}: 期望${m.expected}（${m.intent}）`);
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
  if (Array.isArray(detail.items)) {
    for (const d of detail.items.slice(0, 20)) {
      if (d.rule) {
        out.push(`${d.ref}: 角度 ${d.angle}°（${d.rule} 期望 ${d.allowed.join('/')}）`);
      } else {
        out.push(`${d.ref}: ${d.reason}（原值 ${d.raw}）`);
      }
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
    issues: result.issues
  }, null, 2);
}
