import { normalizeOutlines } from './parse.mjs';

export const DEFAULT_ANGLE_RULES = [
  { name: '二极管', pattern: 'SOD|SMA|SMB|SMC|DO-\\d|MELF|DIODE', allowed: [0, 180] },
  { name: 'LED', pattern: 'LED', allowed: [0, 180] },
  { name: '极性电容', pattern: 'CAP-EL|ELEC|CP_|CAP_CP|RADIAL|TANT', allowed: [0, 180] }
];

const ERROR = 'ERROR';
const WARN = 'WARN';
const INFO = 'INFO';
const SKIPPED = 'SKIPPED';

function issue(check, severity, message, detail) {
  return { check, severity, message, detail: detail || null };
}

function normAngle(value) {
  if (!Number.isFinite(value)) { return NaN; }
  return ((value % 360) + 360) % 360;
}

function buildBomIndex(entries) {
  const byRef = new Map();
  const conflicts = [];
  for (const entry of entries) {
    for (const ref of entry.designators) {
      const prev = byRef.get(ref);
      if (!prev) {
        byRef.set(ref, entry);
        continue;
      }
      const samePart = prev.manufacturerPart === entry.manufacturerPart
        && prev.footprint === entry.footprint
        && prev.comment === entry.comment;
      if (!samePart) {
        conflicts.push({
          ref,
          a: { part: prev.manufacturerPart || prev.comment, footprint: prev.footprint, source: prev.source },
          b: { part: entry.manufacturerPart || entry.comment, footprint: entry.footprint, source: entry.source }
        });
      }
    }
  }
  return { byRef, conflicts };
}

function buildPnpIndex(entries) {
  const byRef = new Map();
  const conflicts = [];
  for (const entry of entries) {
    const prev = byRef.get(entry.designator);
    if (!prev) {
      byRef.set(entry.designator, entry);
      continue;
    }
    if (prev.footprint !== entry.footprint) {
      conflicts.push({
        ref: entry.designator,
        a: { part: prev.device, footprint: prev.footprint, source: prev.source },
        b: { part: entry.device, footprint: entry.footprint, source: entry.source }
      });
    }
  }
  return { byRef, conflicts };
}

export function verdictOf(issues) {
  if (issues.some((it) => it.severity === ERROR)) { return 'FAIL'; }
  if (issues.some((it) => it.severity === SKIPPED)) { return 'INCOMPLETE'; }
  return 'PASS';
}

export function runChecks(model, options = {}) {
  if (Array.isArray(model.boards) && model.boards.length > 1) {
    return runMultiBoard(model, options);
  }
  const issues = [];
  const rules = options.rules || model.rules || DEFAULT_ANGLE_RULES;
  const hasNetlist = Boolean(model.netlist && Array.isArray(model.netlist.components) && model.netlist.components.length > 0);

  const bomIndex = buildBomIndex(model.bom.entries);
  const pnpIndex = buildPnpIndex(model.pnp.entries);

  const netByRef = new Map();
  for (const comp of model.netlist.components) {
    if (!comp.designator) { continue; }
    if (!netByRef.has(comp.designator)) {
      netByRef.set(comp.designator, comp);
    }
  }

  const bomSet = bomIndex.byRef;
  const pnpSet = pnpIndex.byRef;
  const netSet = netByRef;

  checkAnnotation(issues, bomSet, pnpSet, netSet);
  checkConflicts(issues, bomIndex.conflicts, pnpIndex.conflicts);
  checkRefdesAlignment(issues, bomSet, pnpSet, netSet, hasNetlist);
  checkFootprints(issues, bomSet, pnpSet, model, hasNetlist);
  checkQuantities(issues, bomSet, pnpSet, model);
  checkAngles(issues, model.pnp.entries, rules);
  checkBoardBounds(issues, model.pnp.entries, model, options);
  checkEmptySources(issues, model);

  return {
    issues,
    summary: summarize(issues),
    verdict: verdictOf(issues),
    sets: { bom: bomSet.size, pnp: pnpSet.size, net: netSet.size }
  };
}

function runMultiBoard(model, options) {
  const issues = [];
  const boards = [];
  for (const b of model.boards) {
    const sub = Object.assign({}, model, {
      boards: undefined,
      pnp: b.pnp,
      outlines: b.outline ? [b.outline] : [],
      pcbComponents: b.components || []
    });
    const r = runChecks(sub, options);
    for (const it of r.issues) {
      issues.push(Object.assign({}, it, { board: b.name, message: `[${b.name}] ${it.message}` }));
    }
    boards.push({ name: b.name, verdict: r.verdict, summary: r.summary });
  }
  const summary = summarize(issues);
  return {
    issues,
    summary,
    verdict: verdictOf(issues),
    sets: { boards: model.boards.length },
    boards
  };
}

function checkAnnotation(issues, bomSet, pnpSet, netSet) {
  const all = new Map();
  for (const ref of [...bomSet.keys(), ...pnpSet.keys(), ...netSet.keys()]) {
    all.set(ref, true);
  }
  const bad = Array.from(all.keys()).filter((ref) => ref.includes('?'));
  if (bad.length > 0) {
    issues.push(issue('V0', ERROR,
      `${bad.length} 个位号未标注，三份文件无法互相比对`,
      { designators: bad.sort() }));
  }
}

function checkConflicts(issues, bomConflicts, pnpConflicts) {
  if (bomConflicts.length > 0) {
    issues.push(issue('V2', ERROR,
      `${bomConflicts.length} 个位号在不同图页里对应不同物料`,
      { conflicts: bomConflicts }));
  }
  if (pnpConflicts.length > 0) {
    issues.push(issue('V2', ERROR,
      `${pnpConflicts.length} 个位号在不同 PCB 里封装不同`,
      { conflicts: pnpConflicts }));
  }
}

function checkRefdesAlignment(issues, bomSet, pnpSet, netSet, hasNetlist) {
  if (!hasNetlist) {
    // 没有网表时只做 BOM ↔ 坐标 双向位号比对；与网表相关的 V1/V6 记为跳过，不冒充通过。
    const bomOnly = Array.from(bomSet.keys()).filter((r) => !pnpSet.has(r)).sort();
    const pnpOnly = Array.from(pnpSet.keys()).filter((r) => !bomSet.has(r)).sort();
    if (bomOnly.length > 0 || pnpOnly.length > 0) {
      issues.push(issue('V1', ERROR,
        `位号集合不一致：仅在 BOM 出现 ${bomOnly.length} 个 / 仅在坐标出现 ${pnpOnly.length} 个`,
        { bomOnly, pnpOnly }));
    } else if (bomSet.size > 0 || pnpSet.size > 0) {
      issues.push(issue('V1', INFO, `BOM 与坐标位号一致（各 ${bomSet.size} / ${pnpSet.size} 个）`));
    }
    issues.push(issue('V1', SKIPPED, '未提供网表：跳过「生产包 ↔ 网表」位号核对', { missing: 'netlist' }));
    issues.push(issue('V6', SKIPPED, '未提供网表：跳过工程意图（Add into BOM / Convert to PCB）核对', { missing: 'netlist' }));
    return;
  }

  const union = new Set([...bomSet.keys(), ...pnpSet.keys(), ...netSet.keys()]);
  const missingInNet = [];
  const intentMismatch = [];

  for (const ref of Array.from(union).sort()) {
    const net = netSet.get(ref);
    const inBom = bomSet.has(ref);
    const inPnp = pnpSet.has(ref);

    if (!net) {
      missingInNet.push({ ref, inBom, inPnp });
      continue;
    }
    if (net.addIntoBom && !inBom) {
      intentMismatch.push({ ref, expected: 'BOM', intent: 'Add into BOM = yes' });
    }
    if (!net.addIntoBom && inBom) {
      intentMismatch.push({ ref, expected: '不在 BOM', intent: 'Add into BOM = no' });
    }
    if (net.convertToPcb && !inPnp) {
      intentMismatch.push({ ref, expected: '坐标文件', intent: 'Convert to PCB = yes' });
    }
    if (!net.convertToPcb && inPnp) {
      intentMismatch.push({ ref, expected: '不在坐标文件', intent: 'Convert to PCB = no' });
    }
  }

  if (missingInNet.length > 0) {
    issues.push(issue('V1', ERROR,
      `${missingInNet.length} 个位号出现在生产包里但网表中不存在`,
      { designators: missingInNet }));
  }

  if (intentMismatch.length > 0) {
    issues.push(issue('V6', ERROR,
      `${intentMismatch.length} 个位号的工程意图与生产包实际内容不符`,
      { mismatches: intentMismatch }));
  }

  if (missingInNet.length === 0 && intentMismatch.length === 0 && union.size > 0) {
    issues.push(issue('V1', INFO,
      `位号对齐：BOM ${bomSet.size} / 坐标 ${pnpSet.size} / 网表 ${netSet.size}（已按位号去重）`));
  }
}

function checkFootprints(issues, bomSet, pnpSet, model, hasNetlist) {
  const diffs = [];
  let compared = 0;
  for (const ref of Array.from(bomSet.keys()).sort()) {
    if (!pnpSet.has(ref)) { continue; }
    const bom = bomSet.get(ref);
    const pnp = pnpSet.get(ref);
    compared += 1;
    if (bom.footprint !== pnp.footprint) {
      diffs.push({ ref, bom: bom.footprint, pnp: pnp.footprint });
    }
  }

  if (diffs.length > 0) {
    issues.push(issue('V2', ERROR,
      `${diffs.length} 个位号的封装名在 BOM 与坐标文件中不一致`,
      { diffs }));
  } else if (compared > 0) {
    issues.push(issue('V2', INFO, `封装名一致：BOM ↔ 坐标（比对 ${compared} 个位号）`));
  }

  if (!hasNetlist) {
    issues.push(issue('V2', SKIPPED, '未提供网表：跳过「网表 ↔ 生产包」封装一致性核对', { missing: 'netlist' }));
    return;
  }

  const pcbComps = Array.isArray(model.pcbComponents) ? model.pcbComponents : [];
  if (pcbComps.length === 0) {
    issues.push(issue('V2', SKIPPED,
      '未提供 PCB 元件清单（封装的 UUID→名称映射）：跳过「网表 ↔ 生产包」封装一致性核对',
      { missing: 'components' }));
    return;
  }

  const byRef = new Map();
  for (const c of pcbComps) {
    if (c.designator) { byRef.set(c.designator, c); }
  }
  const netDiffs = [];
  let comparedNet = 0;
  const seenNet = new Set();
  for (const comp of model.netlist.components) {
    if (!comp.designator || seenNet.has(comp.designator)) { continue; }
    seenNet.add(comp.designator);
    const pc = byRef.get(comp.designator);
    if (!pc) { continue; }
    const bom = bomSet.get(comp.designator);
    const uuidMismatch = Boolean(comp.footprintUuid && pc.footprintUuid && comp.footprintUuid !== pc.footprintUuid);
    const nameMismatch = Boolean(bom && pc.footprint && bom.footprint !== pc.footprint);
    if (uuidMismatch || nameMismatch) {
      netDiffs.push({
        ref: comp.designator,
        bom: bom ? bom.footprint : '(无)',
        netlistUuid: comp.footprintUuid || '',
        pcbFootprint: pc.footprint || '',
        pcbUuid: pc.footprintUuid || ''
      });
    } else {
      comparedNet += 1;
    }
  }

  if (netDiffs.length > 0) {
    issues.push(issue('V2', ERROR,
      `${netDiffs.length} 个位号的封装在网表与生产包之间不一致`,
      { netDiffs }));
  } else if (comparedNet > 0) {
    issues.push(issue('V2', INFO, `网表封装一致：UUID→名称解析后比对 ${comparedNet} 个位号`));
  }
}

function checkQuantities(issues, bomSet, pnpSet, model) {
  const qtyRows = [];
  const seenRows = new Set();
  for (const entry of model.bom.entries) {
    const key = `${entry.source}|${entry.designators.join(',')}`;
    if (seenRows.has(key)) { continue; }
    seenRows.add(key);
    const count = entry.designators.length;
    if (count > 0 && Number.isFinite(entry.quantity) && entry.quantity !== count) {
      qtyRows.push({ source: entry.source, designators: entry.designators.join(','), quantity: entry.quantity, count });
    }
  }

  const bomByPart = new Map();
  for (const [ref, entry] of bomSet) {
    const key = entry.manufacturerPart || entry.supplierPart || entry.comment;
    if (!key) { continue; }
    if (!bomByPart.has(key)) { bomByPart.set(key, new Set()); }
    bomByPart.get(key).add(ref);
  }

  const pnpByPart = new Map();
  for (const [ref, entry] of pnpSet) {
    const key = entry.device || entry.footprint;
    if (!key) { continue; }
    if (!pnpByPart.has(key)) { pnpByPart.set(key, new Set()); }
    pnpByPart.get(key).add(ref);
  }

  const diffs = [];
  for (const [part, refs] of bomByPart) {
    if (!pnpByPart.has(part)) { continue; }
    const pnpCount = pnpByPart.get(part).size;
    if (refs.size !== pnpCount) {
      diffs.push({ part, bomCount: refs.size, pnpCount });
    }
  }

  if (qtyRows.length > 0) {
    issues.push(issue('V3', ERROR,
      `${qtyRows.length} 行 BOM 的 Quantity 与该行位号个数不一致`,
      { qtyRows }));
  }
  if (diffs.length > 0) {
    issues.push(issue('V3', ERROR,
      `${diffs.length} 个料号的 BOM 位号数与被贴装位号数不一致`,
      { diffs }));
  }
  if (qtyRows.length === 0 && diffs.length === 0 && bomByPart.size > 0) {
    issues.push(issue('V3', INFO, `料号数量一致（${bomByPart.size} 个料号，按去重位号计；BOM 行内 Quantity 自洽）`));
  }
}

function checkAngles(issues, pnpEntries, rules) {
  const offGrid = [];
  const suspicious = [];
  const seen = new Set();

  for (const entry of pnpEntries) {
    if (seen.has(entry.designator)) { continue; }
    seen.add(entry.designator);

    const angle = normAngle(entry.rotation);
    if (!Number.isFinite(angle)) {
      offGrid.push({ ref: entry.designator, raw: entry.rawRotation, reason: '角度无法解析' });
      continue;
    }
    if (angle % 90 !== 0) {
      offGrid.push({ ref: entry.designator, raw: entry.rawRotation, reason: '不在 90° 栅格上' });
      continue;
    }
    for (const rule of rules) {
      if (!new RegExp(rule.pattern, 'i').test(entry.footprint)) { continue; }
      if (!rule.allowed.includes(angle)) {
        suspicious.push({
          ref: entry.designator,
          footprint: entry.footprint,
          rule: rule.name,
          angle,
          allowed: rule.allowed
        });
      }
      break;
    }
  }

  if (offGrid.length > 0) {
    issues.push(issue('V4', ERROR, `${offGrid.length} 个位号角度不在 90° 栅格上`, { items: offGrid }));
  }
  if (suspicious.length > 0) {
    issues.push(issue('V4', WARN,
      `${suspicious.length} 个极性元件角度可疑，需人工确认`, { items: suspicious }));
  }
  if (offGrid.length === 0 && suspicious.length === 0 && seen.size > 0) {
    issues.push(issue('V4', INFO, `角度检查通过（${seen.size} 个位号）`));
  }
}

function checkBoardBounds(issues, pnpEntries, model, options) {
  const outlines = normalizeOutlines(model.outlines || model.outline);
  if (outlines.length === 0) {
    issues.push(issue('V5', SKIPPED, '未提供板框几何：跳过板外坐标检查', { missing: 'outline' }));
    return;
  }
  const margin = Number(options.edgeMarginMm !== undefined ? options.edgeMarginMm : (model.edgeMarginMm || 0)) || 0;
  const seen = new Set();
  const badCoords = [];
  const outside = [];
  for (const entry of pnpEntries) {
    if (!entry.designator || seen.has(entry.designator)) { continue; }
    seen.add(entry.designator);
    if (!Number.isFinite(entry.x) || !Number.isFinite(entry.y)) {
      badCoords.push({ ref: entry.designator, rawX: String(entry.x), rawY: String(entry.y) });
      continue;
    }
    const inside = outlines.some((o) => entry.x >= o.minX - margin && entry.x <= o.maxX + margin
      && entry.y >= o.minY - margin && entry.y <= o.maxY + margin);
    if (!inside) {
      outside.push({ ref: entry.designator, x: entry.x, y: entry.y });
    }
  }
  if (badCoords.length > 0) {
    issues.push(issue('V5', ERROR, `${badCoords.length} 个位号坐标无法解析`, { badCoords }));
  }
  if (outside.length > 0) {
    issues.push(issue('V5', ERROR,
      `${outside.length} 个位号坐标落在板框之外`,
      { items: outside, outlines: outlines.map((o) => ({ minX: o.minX, minY: o.minY, maxX: o.maxX, maxY: o.maxY })), margin }));
  } else if (badCoords.length === 0 && seen.size > 0) {
    issues.push(issue('V5', INFO, `板内坐标检查通过（${seen.size} 个位号落在板框内）`));
  }
}

function checkEmptySources(issues, model) {
  const emptyBoms = model.bom.emptySources || [];
  const emptyPnps = model.pnp.emptySources || [];
  if (emptyBoms.length > 0 || emptyPnps.length > 0) {
    issues.push(issue('V1', WARN, '部分来源没有任何器件（可能为空图页或空板）', {
      notes: [
        ...emptyBoms.map((p) => `空 BOM: ${p}`),
        ...emptyPnps.map((p) => `空坐标: ${p}`)
      ]
    }));
  }
}

function summarize(issues) {
  const counts = { ERROR: 0, WARN: 0, INFO: 0, SKIPPED: 0 };
  for (const it of issues) {
    if (counts[it.severity] === undefined) { counts[it.severity] = 0; }
    counts[it.severity] += 1;
  }
  return counts;
}