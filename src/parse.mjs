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
