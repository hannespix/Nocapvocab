import {FILE_SIZE_LIMIT, pairsFromRows} from './import-files.js';

export const isModernOffice = extension => ['docx','xlsx','pptx','odt'].includes(extension);

function pagesLabel(start, end) {
  return end - start === 1 ? 'Seite ' + (start + 1) : 'Seiten ' + (start + 1) + '–' + end;
}

export async function pdfSections(file, PDFDocument, ranges) {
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
  return ranges
    ? ranges.map(([start,end]) => section(start,end))
    : Array.from({length:Math.ceil(count / 2)}, (_, index) => section(index * 2, Math.min(count, index * 2 + 2)));
}

function pdfRows(items) {
  const text = items.filter(item => item.str?.trim());
  if (text.some(({str,dir,transform}) => /[\uFFFD\uE000-\uF8FF]/u.test(str) ||
    dir !== 'ltr' || Math.abs(transform[1]) > .5 || Math.abs(transform[2]) > .5)) return [];
  text.sort((a,b) => b.transform[5] - a.transform[5]);
  const rows = [];
  for (const item of text) {
    const y = item.transform[5], previous = rows.at(-1);
    if (previous && previous.y - y <= 2) previous.items.push(item);
    else rows.push({y,items:[item]});
  }
  return rows.map(({y,items}) => {
    const cells = [];
    for (const {str,width,transform:[,,,,x]} of items.sort((a,b) => a.transform[4] - b.transform[4])) {
      const cell = cells.at(-1);
      const trailingSpace = /\s$/u.test(str);
      if (!cell || x - cell.end >= 14) cells.push({x,end:x+width,text:str.trim(),trailingSpace});
      else {
        const spacer = cell.trailingSpace || /^\s/u.test(str) || x - cell.end > 1 ? ' ' : '';
        cell.text += spacer + str.trim();
        cell.end = Math.max(cell.end,x+width);
        cell.trailingSpace = trailingSpace;
      }
    }
    return {y,cells};
  });
}

function pdfTable(rows, language, previous) {
  const label = cell => cell.text.toLowerCase().replace(/[:.]+$/u,'').trim();
  const sourceHeader = language === 'fr' ? /^(fr|français|french|französisch)$/u : /^(en|anglais|englisch|english)$/u;
  const germanHeader = /^(de|deutsch|german|allemand)$/u;
  let layout, start = 0;
  for (const [index,{cells}] of rows.slice(0,6).entries()) {
    const names = cells.map(label);
    const german = names.findIndex(name => germanHeader.test(name));
    const source = names.findIndex(name => sourceHeader.test(name));
    const verbs = language === 'en' && names.length === 4 && german === 3 &&
      /^(base form|infinitive|infinitiv|grundform)$/u.test(names[0]) &&
      /^(simple past|past simple)$/u.test(names[1]) && names[2] === 'past participle';
    if (verbs || names.length === 2 && source >= 0 && german >= 0) {
      if (rows.slice(0,index).some(row => row.cells.length > 1)) return null;
      layout = {x:cells.map(cell => cell.x),german,source:verbs ? [0,1,2] : [source]};
      start = index + 1;
      break;
    }
  }
  layout ||= previous;
  const data = rows.slice(start);
  if (!layout || !data.length || data.some(({cells}) => cells.length !== layout.x.length ||
    cells.some(({x,text},index) => Math.abs(x-layout.x[index]) > 6 || text.length > 250))) return null;
  return {layout,pairs:data.map(({cells}) => [
    layout.source.map(index => cells[index].text).join(' – '), cells[layout.german].text
  ])};
}

// Only consistent, labelled tables bypass recognition. Text with an unclear layout
// goes to the existing analyser, and pages with images retain their original PDF.
export async function pdfImportParts(file, {pdfjs, loadPdfLib, language, signal, onPage}) {
  const task = pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()), isEvalSupported:false, useWasm:false, verbosity:0});
  const cancel = () => { task.destroy().catch(() => {}); };
  signal?.addEventListener('abort',cancel,{once:true});
  const pages = [];
  let priorTable;
  const imageOps = new Set(Object.entries(pdfjs.OPS).filter(([name]) => /^paint.*Image/.test(name)).map(([,id]) => id));
  try {
    signal?.throwIfAborted();
    const doc = await task.promise;
    for (let number = 1; number <= doc.numPages; number++) {
      signal?.throwIfAborted();
      onPage?.(number,doc.numPages);
      const page = await doc.getPage(number);
      let part;
      try {
        if (page.rotate % 360 === 0) {
          const content = await page.getTextContent();
          const rows = pdfRows(content.items).filter(({y,cells}) => !(y-page.view[1] < 38 &&
            cells.length === 1 && /^(?:seite\s+)?\d+(?:\s*\/\s*\d+)?$/iu.test(cells[0].text)));
          const enoughText = rows.length >= 2 && rows.reduce((sum,row) =>
            sum + row.cells.reduce((n,cell) => n+cell.text.length,0), 0) >= 24;
          if (enoughText && !(await page.getOperatorList()).fnArray.some(op => imageOps.has(op))) {
            const table = pdfTable(rows,language,priorTable);
            part = table ? {pairs:table.pairs,layout:table.layout}
              : {text:rows.map(row => row.cells.map(cell => cell.text).join('\t')).join('\n')};
          }
        }
      } catch {
        signal?.throwIfAborted();
      } finally {
        page.cleanup();
      }
      pages.push(part || {});
      priorTable = part?.layout;
    }
  } catch {
    signal?.throwIfAborted();
    return pdfSections(file,await loadPdfLib());
  } finally {
    signal?.removeEventListener('abort',cancel);
    await task.destroy().catch(() => {});
  }
  if (!pages.length) throw Error('Das PDF enthält keine Seiten.');
  const ordered = [], ranges = [];
  for (let index=0;index<pages.length;) {
    const start = index, page = pages[index++];
    if (page.pairs) {
      ordered.push({pairs:page.pairs,label:pagesLabel(start,index)});
    } else if (page.text) {
      const text = [page.text];
      while (pages[index]?.text && index-start < 4) text.push(pages[index++].text);
      ordered.push(...textSections(text.join('\n'),pagesLabel(start,index)));
    } else {
      if (index < pages.length && !pages[index].pairs && !pages[index].text) index++;
      ordered.push(ranges.length);
      ranges.push([start,index]);
    }
  }
  const scans = ranges.length ? await pdfSections(file,await loadPdfLib(),ranges) : [];
  return ordered.map(part => typeof part === 'number' ? scans[part] : part);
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
