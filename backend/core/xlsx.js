// Générateur de classeurs Excel (.xlsx) sans dépendance externe.
// Un .xlsx est une archive ZIP de fichiers XML (format Office Open XML).

const zlib = require('zlib');

// ---------- ZIP minimal (compression deflate) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(entries) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals = [], centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const comp = zlib.deflateRawSync(raw);
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10); central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, comp);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ---------- Classeur ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

// Styles : 0 normal, 1 en-tête, 2 date+heure, 3 nombre 0,0, 4 nombre 0,000, 5 titre, 6 texte gris
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/><numFmt numFmtId="165" formatCode="0.0"/><numFmt numFmtId="166" formatCode="0.000"/><numFmt numFmtId="167" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="6"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF5B6472"/><name val="Calibri"/></font><font><b/><sz val="22"/><color rgb="FF0F1B2D"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF0F1B2D"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F1A2B"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F6FA"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="17">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const colName = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

// Date JS -> numéro de série Excel, en heure locale du serveur
const excelDate = (ts) => (ts - new Date(ts).getTimezoneOffset() * 60000) / 86400000 + 25569;

/**
 * sheet = { name, title?, subtitle?, columns: [{ header, width, type: 'text'|'date'|'day'|'n1'|'n3'|'int'|'money' }], rows: [[...]] }
 */
// Mise en page d'une feuille : ligne d'en-tête du tableau (1 = première ligne)
const headerRowOf = (sheet) => (sheet.title ? 1 : 0) + (sheet.subtitle ? 1 : 0) + (sheet.title || sheet.subtitle ? 1 : 0) + 1;

// Feuille libre (synthèse) : sheet.rows = [{ h?, cells: [[valeur, style] | null, ...] }], sheet.widths, sheet.merges ['A1:H1']
function freeXml(sheet, drawing) {
  const rows = sheet.rows.map((row, i) => {
    const cells = row.cells.map((c, j) => {
      if (!c || c[0] === null || c[0] === undefined || c[0] === '') return c && c[1] ? `<c r="${colName(j)}${i + 1}" s="${c[1]}"/>` : '';
      const ref = `${colName(j)}${i + 1}`;
      return typeof c[0] === 'number' ? `<c r="${ref}" s="${c[1] || 0}"><v>${c[0]}</v></c>` : `<c r="${ref}" t="inlineStr" s="${c[1] || 0}"><is><t xml:space="preserve">${esc(c[0])}</t></is></c>`;
    });
    return `<row r="${i + 1}"${row.h ? ` ht="${row.h}" customHeight="1"` : ''}>${cells.join('')}</row>`;
  });
  const cols = sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const merges = sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>
<cols>${cols}</cols><sheetData>${rows.join('')}</sheetData>${merges}${drawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
}

function sheetXml(sheet, drawing) {
  if (sheet.free) return freeXml(sheet, drawing);
  const out = [];
  let r = 1;
  const rowXml = (cells, height) => `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`;
  const cell = (c, v, style, type) => {
    const ref = `${colName(c)}${r}`;
    if (v === null || v === undefined || v === '') return '';
    if (type === 'text' || typeof v === 'string') return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    if (!Number.isFinite(v)) return '';
    return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
  };
  if (sheet.title) { out.push(rowXml([cell(0, sheet.title, 5, 'text')], 22)); r++; }
  if (sheet.subtitle) { out.push(rowXml([cell(0, sheet.subtitle, 6, 'text')])); r++; }
  if (sheet.title || sheet.subtitle) { r++; }
  const headerRow = r;
  out.push(rowXml(sheet.columns.map((col, i) => cell(i, col.header, 1, 'text')), 20)); r++;
  const STYLE = { date: 2, n1: 3, n3: 4, int: 0, text: 0, day: 7, money: 8 }; // money : entier avec séparateur de milliers
  for (const row of sheet.rows) {
    out.push(rowXml(row.map((v, i) => {
      const t = sheet.columns[i].type || 'text';
      const isDate = t === 'date' || t === 'day';
      return cell(i, isDate && typeof v === 'number' ? excelDate(v) : v, STYLE[t] ?? 0, isDate ? 'num' : t);
    })));
    r++;
  }
  const lastCol = colName(sheet.columns.length - 1);
  const cols = sheet.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 14}" customWidth="1"/>`).join('');
  const filter = sheet.rows.length ? `<autoFilter ref="A${headerRow}:${lastCol}${r - 1}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols><sheetData>${out.join('')}</sheetData>${filter}${drawing ? '<drawing r:id="rId1"/>' : ''}</worksheet>`;
}

function safeSheetName(name, used) {
  let base = String(name).replace(/[\[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Feuille';
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 28)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}

// ---------- Graphiques natifs ----------
const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart', NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const quote = (n) => `'${n.replace(/'/g, "''")}'`;
const absRef = (sheetName, col, r1, r2) => `${quote(sheetName)}!$${colName(col)}$${r1}${r2 ? `:$${colName(col)}$${r2}` : ''}`;
const numCache = (vals, fmt) => `<c:numCache><c:formatCode>${esc(fmt)}</c:formatCode><c:ptCount val="${vals.length}"/>${vals.map((v, i) => (Number.isFinite(v) ? `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>` : '')).join('')}</c:numCache>`;
const richText = (text, sz, bold) => `<c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="${sz}" b="${bold ? 1 : 0}"/></a:pPr><a:r><a:rPr lang="fr-FR" sz="${sz}" b="${bold ? 1 : 0}"/><a:t>${esc(text)}</a:t></a:r></a:p></c:rich></c:tx>`;

/**
 * chart = { kind: 'col'|'stack'|'line'|'barh', title, yTitle?, data?: nom de la feuille des données (par défaut la feuille elle-même),
 *           cat: colonne des repères, series: [{ col, color }], from: [colonne, ligne], to: [colonne, ligne] }
 * Les données sont celles du tableau de la feuille (lignes sous l'en-tête) ; l'Excel les relit à l'ouverture.
 */
function chartXml(chart, ds, dsName, headerRow) {
  const r1 = headerRow + 1, r2 = headerRow + ds.rows.length;
  const catType = ds.columns[chart.cat].type;
  const isDate = catType === 'day' || catType === 'date';
  const catVals = ds.rows.map((row) => (isDate ? excelDate(row[chart.cat]) : row[chart.cat]));
  const cat = isDate
    ? `<c:cat><c:numRef><c:f>${esc(absRef(dsName, chart.cat, r1, r2))}</c:f>${numCache(catVals, 'dd/mm')}</c:numRef></c:cat>`
    : `<c:cat><c:strRef><c:f>${esc(absRef(dsName, chart.cat, r1, r2))}</c:f><c:strCache><c:ptCount val="${catVals.length}"/>${catVals.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v ?? '')}</c:v></c:pt>`).join('')}</c:strCache></c:strRef></c:cat>`;
  const line = chart.kind === 'line';
  const sers = chart.series.map((sr, i) => {
    const vals = ds.rows.map((row) => (typeof row[sr.col] === 'number' ? row[sr.col] : NaN));
    const fill = `<a:solidFill><a:srgbClr val="${sr.color}"/></a:solidFill>`;
    const head = `<c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>${esc(absRef(dsName, sr.col, headerRow))}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(ds.columns[sr.col].header)}</c:v></c:pt></c:strCache></c:strRef></c:tx>`;
    const val = `<c:val><c:numRef><c:f>${esc(absRef(dsName, sr.col, r1, r2))}</c:f>${numCache(vals, 'General')}</c:numRef></c:val>`;
    return line
      ? `<c:ser>${head}<c:spPr><a:ln w="28575" cap="rnd">${fill}<a:round/></a:ln></c:spPr><c:marker><c:symbol val="none"/></c:marker>${cat}${val}<c:smooth val="0"/></c:ser>`
      : `<c:ser>${head}<c:spPr>${fill}</c:spPr><c:invertIfNegative val="0"/>${cat}${val}</c:ser>`;
  }).join('');
  const horiz = chart.kind === 'barh';
  const plot = line
    ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${sers}<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>`
    : `<c:barChart><c:barDir val="${horiz ? 'bar' : 'col'}"/><c:grouping val="${chart.kind === 'stack' ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${sers}<c:gapWidth val="50"/>${chart.kind === 'stack' ? '<c:overlap val="100"/>' : ''}<c:axId val="111"/><c:axId val="222"/></c:barChart>`;
  const axText = '<c:txPr><a:bodyPr/><a:p><a:pPr><a:defRPr sz="900"/></a:pPr><a:endParaRPr lang="fr-FR"/></a:p></c:txPr>';
  const axes = `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="${horiz ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${horiz ? 'l' : 'b'}"/>${isDate ? '<c:numFmt formatCode="dd/mm" sourceLinked="0"/>' : ''}<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${axText}<c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`
    + `<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${horiz ? 'b' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="DDE4ED"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>${chart.yTitle ? `<c:title>${richText(chart.yTitle, 900, false)}<c:overlay val="0"/></c:title>` : ''}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${axText}<c:crossAx val="111"/><c:crosses val="${horiz ? 'max' : 'autoZero'}"/><c:crossBetween val="between"/></c:valAx>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}"><c:roundedCorners val="0"/><c:chart><c:title>${richText(chart.title, 1200, true)}<c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}${axes}</c:plotArea>${chart.series.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="DDE4ED"/></a:solidFill></a:ln></c:spPr></c:chartSpace>`;
}

const anchor = (from, to) => `<xdr:from><xdr:col>${from[0]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${from[1]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${to[0]}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${to[1]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>`;

function buildWorkbook(sheets) {
  const used = new Set();
  const names = sheets.map((s) => safeSheetName(s.name, used));
  // Graphiques et image : pièces annexes de chaque feuille qui en porte
  const extra = [], overrides = [], sheetRels = new Map();
  let nChart = 0, nDraw = 0, nImg = 0;
  sheets.forEach((s, i) => {
    if (!s.charts?.length && !s.images?.length) return;
    nDraw++;
    const rels = [];
    const anchors = [];
    let id = 1;
    for (const ch of s.charts || []) {
      const di = ch.data ? sheets.findIndex((x) => x.name === ch.data) : i;
      if (di < 0 || sheets[di].free) throw new Error(`Graphique : feuille de données introuvable (${ch.data})`);
      nChart++;
      extra.push({ name: `xl/charts/chart${nChart}.xml`, data: chartXml(ch, sheets[di], names[di], headerRowOf(sheets[di])) });
      overrides.push(`<Override PartName="/xl/charts/chart${nChart}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
      rels.push(`<Relationship Id="rId${id}" Type="${NS_R}/chart" Target="../charts/chart${nChart}.xml"/>`);
      anchors.push(`<xdr:twoCellAnchor>${anchor(ch.from, ch.to)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id + 1}" name="Graphique ${nChart}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" r:id="rId${id}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`);
      id++;
    }
    for (const im of s.images || []) {
      nImg++;
      const ext = im.type === 'jpeg' ? 'jpeg' : 'png', { cx, cy } = { cx: Math.round(im.w * 9525), cy: Math.round(im.h * 9525) };
      extra.push({ name: `xl/media/image${nImg}.${ext}`, data: im.buf });
      rels.push(`<Relationship Id="rId${id}" Type="${NS_R}/image" Target="../media/image${nImg}.${ext}"/>`);
      anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${im.from[0]}</xdr:col><xdr:colOff>${Math.round((im.dx || 0) * 9525)}</xdr:colOff><xdr:row>${im.from[1]}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id + 1}" name="${esc(im.name || 'Logo')}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="${Math.round((im.x || 0) * 9525)}" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`);
      id++;
    }
    extra.push({ name: `xl/drawings/drawing${nDraw}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_A}" xmlns:r="${NS_R}">${anchors.join('')}</xdr:wsDr>` });
    extra.push({ name: `xl/drawings/_rels/drawing${nDraw}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>` });
    overrides.push(`<Override PartName="/xl/drawings/drawing${nDraw}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
    extra.push({ name: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${NS_R}/drawing" Target="../drawings/drawing${nDraw}.xml"/></Relationships>` });
    sheetRels.set(i, true);
  });
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}${overrides.join('')}<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: STYLES },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s, sheetRels.has(i)) })),
    ...extra
  ];
  return zip(files);
}

module.exports = { buildWorkbook, crc32 };
