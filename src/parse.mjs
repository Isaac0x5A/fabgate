import fs from 'node:fs';

export function readTextFile(path) {
  const buf = fs.readFileSync(path);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.from(buf.subarray(2));
    swapped.swap16();
    return swapped.toString('utf16le');
  }
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

export function parseTsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { header: [], rows: [] };
  }
  const header = lines[0].split('\t').map(cleanCell);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split('\t').map(cleanCell);
    const row = {};
    for (let c = 0; c < header.length; c++) {
      row[header[c]] = cells[c] !== undefined ? cells[c] : '';
    }
    rows.push(row);
  }
  return { header, rows };
}

function cleanCell(cell) {
  return String(cell).replace(/^"+|"+$/g, '').trim();
}

export function splitDesignators(value) {
  return String(value || '')
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function toNumber(value) {
  const m = String(value || '').trim().match(/^(-?\d+(?:\.\d+)?)\s*(mm|mil)?$/i);
  return m ? Number(m[1]) : NaN;
}

export function loadBom(filePaths) {
  const entries = [];
  const warnings = [];
  const emptySources = [];
  for (const path of filePaths) {
    const text = readTextFile(path);
    const { header, rows } = parseTsv(text);
    const need = ['Designator', 'Quantity', 'Footprint'];
    const missing = need.filter((k) => !header.includes(k));
    if (missing.length > 0) {
      warnings.push(`${path}: BOM 缺少列 ${missing.join(', ')}`);
      continue;
    }
    if (rows.length === 0) {
      emptySources.push(path);
      continue;
    }
    for (const row of rows) {
      const designators = splitDesignators(row['Designator']);
      entries.push({
        source: path,
        designators,
        quantity: Number(row['Quantity']) || 0,
        footprint: row['Footprint'] || '',
        comment: row['Comment'] || '',
        value: row['Value'] || '',
        manufacturerPart: row['Manufacturer Part'] || '',
        supplierPart: row['Supplier Part'] || ''
      });
    }
  }
  return { entries, warnings, emptySources };
}

export function loadPnp(filePaths) {
  const entries = [];
  const warnings = [];
  const emptySources = [];
  for (const path of filePaths) {
    const text = readTextFile(path);
    const { header, rows } = parseTsv(text);
    const need = ['Designator', 'Footprint', 'Mid X', 'Mid Y', 'Rotation'];
    const missing = need.filter((k) => !header.includes(k));
    if (missing.length > 0) {
      warnings.push(`${path}: 坐标文件缺少列 ${missing.join(', ')}`);
      continue;
    }
    if (rows.length === 0) {
      emptySources.push(path);
      continue;
    }
    for (const row of rows) {
      entries.push({
        source: path,
        designator: row['Designator'] || '',
        device: row['Device'] || '',
        footprint: row['Footprint'] || '',
        x: toNumber(row['Mid X']),
        y: toNumber(row['Mid Y']),
        rotation: toNumber(row['Rotation']),
        rawRotation: row['Rotation'] || '',
        layer: row['Layer'] || '',
        smd: row['SMD'] || '',
        pins: row['Pins'] || ''
      });
    }
  }
  return { entries, warnings, emptySources };
}

export function loadNetlist(texts) {
  const components = [];
  const warnings = [];
  for (const item of texts) {
    let parsed = null;
    try {
      parsed = JSON.parse(item.text);
    } catch (e) {
      warnings.push(`网表解析失败（${item.page}）: ${e.message}`);
      continue;
    }
    const comps = parsed && parsed.components ? parsed.components : {};
    for (const id of Object.keys(comps)) {
      const props = comps[id] && comps[id].props ? comps[id].props : {};
      components.push({
        page: item.page,
        uniqueId: props['Unique ID'] || id,
        designator: props['Designator'] || '',
        footprintUuid: props['Footprint'] || '',
        addIntoBom: String(props['Add into BOM'] || '').toLowerCase() === 'yes',
        convertToPcb: String(props['Convert to PCB'] || '').toLowerCase() === 'yes',
        manufacturerPart: props['Manufacturer Part'] || '',
        supplierPart: props['Supplier Part'] || ''
      });
    }
  }
  return { components, warnings };
}

// lceda-pro 内部 PCB 坐标 1 单位 = 1 mil = 0.0254 mm；PnP 导出的 Mid X/Y 为同原点毫米值。
export const MIL_TO_MM = 0.0254;

export function normalizeOutline(raw) {
  if (!raw || typeof raw !== 'object') { return null; }
  const o = Array.isArray(raw) ? raw[0] : raw;
  if (!o || typeof o !== 'object') { return null; }
  const scale = o.units === 'mil' ? MIL_TO_MM : 1;
  let minX, minY, maxX, maxY;
  if (Number.isFinite(o.minX) && Number.isFinite(o.minY) && Number.isFinite(o.maxX) && Number.isFinite(o.maxY)) {
    minX = o.minX; minY = o.minY; maxX = o.maxX; maxY = o.maxY;
  } else if (Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.width) && Number.isFinite(o.height)) {
    minX = o.x; minY = o.y; maxX = o.x + o.width; maxY = o.y + o.height;
  } else if (Number.isFinite(o.x0) && Number.isFinite(o.y0) && Number.isFinite(o.x1) && Number.isFinite(o.y1)) {
    minX = o.x0; minY = o.y0; maxX = o.x1; maxY = o.y1;
  } else {
    return null;
  }
  if (minX > maxX) { const t = minX; minX = maxX; maxX = t; }
  if (minY > maxY) { const t = minY; minY = maxY; maxY = t; }
  return {
    minX: minX * scale, minY: minY * scale, maxX: maxX * scale, maxY: maxY * scale,
    units: 'mm', pcb: o.pcb || null, source: o.source || null
  };
}

export function normalizeOutlines(raw) {
  if (!raw) { return []; }
  const list = Array.isArray(raw) ? raw : [raw];
  return list.map(normalizeOutline).filter(Boolean);
}

export function loadOutlineFile(file) {
  return normalizeOutlines(JSON.parse(readTextFile(file)));
}

export function normalizePcbComponents(raw) {
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.components) ? raw.components : []);
  return list.map((c) => ({
    designator: c.designator || c.d || '',
    footprint: c.footprint || '',
    footprintUuid: c.footprintUuid || '',
    layer: c.layer || '',
    x: Number.isFinite(Number(c.x)) ? Number(c.x) : NaN,
    y: Number.isFinite(Number(c.y)) ? Number(c.y) : NaN
  })).filter((c) => c.designator);
}

export function loadPcbComponentsFile(file) {
  return normalizePcbComponents(JSON.parse(readTextFile(file)));
}

export function loadAngleRulesFile(file) {
  const raw = JSON.parse(readTextFile(file));
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.rules) ? raw.rules : null);
  if (!list) { throw new Error('规则文件需要是数组，或 {"rules": [...]}'); }
  return list.map((r, i) => {
    if (!r || typeof r.pattern !== 'string' || !Array.isArray(r.allowed)) {
      throw new Error(`规则 #${i + 1} 缺少 pattern 或 allowed`);
    }
    new RegExp(r.pattern, 'i'); // 提前校验正则可编译
    return { name: String(r.name || `规则${i + 1}`), pattern: r.pattern, allowed: r.allowed.map(Number) };
  });
}
