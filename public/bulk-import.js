import {FILE_SIZE_LIMIT, pairsFromRows} from './import-files.js';

export const isModernOffice = extension => ['docx','xlsx','pptx','odt'].includes(extension);

function pagesLabel(start, end) {
  return end - start === 1 ? 'Seite ' + (start + 1) : 'Seiten ' + (start + 1) + '–' + end;
}

export async function pdfSections(file, PDFDocument) {
  const original = await PDFDocument.load(await file.arrayBuffer(), {updateMetadata:false}).catch(() => {
    throw Error('Das PDF lässt sich nicht lesen. Prüfe, ob es beschädigt oder mit einem Passwort geschützt ist.');
  });
  const count = original.getPageCount();
  if (!count) throw Error('Das PDF enthält keine Seiten.');
  function section(start, end) {
    return {
      label:pagesLabel(start, end),
      async read() {
        const copy = await PDFDocument.create({updateMetadata:false});
        const pages = await copy.copyPages(original, Array.from({length:end-start}, (_, i) => i+start));
        for (const page of pages) copy.addPage(page);
        const blob = new Blob([await copy.save()], {type:'application/pdf'});
        if (blob.size > FILE_SIZE_LIMIT) throw Object.assign(Error(this.label + ' ist für die Analyse zu groß.'), {split:true});
        return blob;
      },
      split() {
        if (end - start < 2) return [];
        const middle = Math.floor((start + end) / 2);
        return [section(start, middle), section(middle, end)];
      }
    };
  }
  return Array.from({length:Math.ceil(count / 2)}, (_, index) => section(index * 2, Math.min(count, index * 2 + 2)));
}

function splitAtBoundary(text, ceiling) {
  const end = Math.min(text.length, ceiling);
  if (end === text.length) return end;
  for (const separator of ['\n', '. ', ' ']) {
    const boundary = text.lastIndexOf(separator, end - 1);
    if (boundary >= end / 2) return boundary + separator.length;
  }
  return end;
}

// Bound both the characters and the number of lines sent to a single analysis.
export function textSections(text, label = 'Text') {
  function make(content, name) {
    return {
      label:name,
      text:content,
      split() {
        if (content.length < 500) return [];
        const cut = splitAtBoundary(content, Math.floor(content.length / 2));
        return [content.slice(0, cut).trim(), content.slice(cut).trim()]
          .filter(Boolean).map((part, i) => make(part, name + ' (' + (i + 1) + ')'));
      }
    };
  }
  const parts = [];
  let pending = text.trim();
  while (pending) {
    let line = 0, limit = 14_000;
    for (let i = 0; i < Math.min(pending.length, limit); i++) {
      if (pending[i] === '\n' && ++line === 100) {
        limit = i + 1;
        break;
      }
    }
    const cut = splitAtBoundary(pending, limit);
    parts.push(pending.slice(0, cut).trim());
    pending = pending.slice(cut).trimStart();
  }
  return parts.map((part, i) => make(part, parts.length === 1 ? label : label + ' ' + (i + 1)));
}

const xmlParts = {
  xlsx:/^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/,
  docx:/^word\/document\.xml$/,
  pptx:/^ppt\/slides\/slide\d+\.xml$/,
  odt:/^content\.xml$/
};
const nodes = (element, name) => [...element.getElementsByTagNameNS('*', name)];
const inlineText = element => nodes(element, 't').map(node => node.textContent).join('');

function parseXml(bytes, strFromU8) {
  const source = strFromU8(bytes);
  if (/<!DOCTYPE/i.test(source)) throw Error('Dateien mit externen XML-Definitionen werden nicht gelesen.');
  const document = new DOMParser().parseFromString(source, 'application/xml');
  if (document.querySelector('parsererror')) throw Error('Ein Abschnitt der Datei ist beschädigt.');
  return document;
}

function sheetRows(document, shared) {
  return nodes(document, 'row').map(row => {
    const fields = [];
    for (const cell of nodes(row, 'c')) {
      const value = nodes(cell, 'v')[0]?.textContent || '';
      const type = cell.getAttribute('t');
      const field = type === 's' ? shared[Number(value)] || '' : type === 'inlineStr' ? inlineText(cell) : value;
      const letters = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      if (!letters) { fields.push(field); continue; }
      const column = [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
      if (column < 200) fields[column] = field;
    }
    return Array.from(fields, value => (value || '').trim());
  }).filter(row => row.some(Boolean));
}

function documentLines(document, extension) {
  if (extension === 'pptx') return nodes(document, 'p').map(inlineText);
  const text = element => extension === 'odt' ? element.textContent.trim() : inlineText(element);
  const lines = [];
  function walk(element) {
    if (['tr','table-row'].includes(element.localName)) {
      const cells = [...element.children].filter(node => ['tc','table-cell'].includes(node.localName));
      lines.push(cells.map(cell => nodes(cell,'p').map(text).filter(Boolean).join(' ')).join('\t'));
    } else if (['p','h'].includes(element.localName)) {
      lines.push(text(element));
    } else {
      for (const child of element.children) walk(child);
    }
  }
  walk(document.documentElement);
  return lines;
}

export async function officeSections(file, extension, {unzipSync, strFromU8}) {
  let expanded = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {filter(entry) {
    if (!xmlParts[extension].test(entry.name)) return false;
    expanded += entry.originalSize;
    if (expanded > 35_000_000) throw Error('Der entpackte Dokumenttext ist zu groß. Speichere den gewünschten Bereich als PDF.');
    return true;
  }});
  const pairs = [], sections = [];
  const shared = entries['xl/sharedStrings.xml'] ? nodes(parseXml(entries['xl/sharedStrings.xml'], strFromU8), 'si').map(inlineText) : [];
  const parts = Object.keys(entries).filter(name => name !== 'xl/sharedStrings.xml')
    .sort((a,b) => a.localeCompare(b, 'en', {numeric:true}));
  for (const [i, name] of parts.entries()) {
    const doc = parseXml(entries[name], strFromU8);
    const label = extension === 'xlsx' ? 'Tabelle ' + (i + 1) : extension === 'pptx' ? 'Folie ' + (i + 1) : 'Dokument';
    if (extension === 'xlsx') {
      const rows = sheetRows(doc, shared);
      const found = pairsFromRows(rows);
      if (found.length) pairs.push(...found);
      else sections.push(...textSections(rows.map(row => row.join('\t')).join('\n'), label));
    } else {
      sections.push(...textSections(documentLines(doc, extension).filter(line => line.trim()).join('\n'), label));
    }
  }
  return {pairs, sections};
}
