export const FILE_SIZE_LIMIT = 6_000_000;
export const BULK_FILE_LIMIT = 25_000_000;
export const MAX_IMPORT_PAIRS = 10_000;
export const DOCUMENT_PAIRS_PER_SECTION = 250;
export const IMPORT_CONCURRENCY = 3;
export const CARD_IMPORT_BATCH = 20;
export const DOCUMENT_TYPES = {
  pdf:'application/pdf', doc:'application/msword',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt:'application/vnd.oasis.opendocument.text', rtf:'application/rtf',
  xls:'application/vnd.ms-excel', xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt:'application/vnd.ms-powerpoint', pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv:'text/csv', tsv:'text/tab-separated-values', txt:'text/plain', md:'text/markdown'
};
export const extensionOf = name => name.split('.').at(-1).toLowerCase();
export const isTableText = extension => ['txt','csv','tsv','md'].includes(extension);

function tableRows(text, delimiter) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') {
      field += '"';
      i++;
    } else if (char === '"' && (quoted || !field.trim())) {
      quoted = !quoted;
    } else if (!quoted && (char === delimiter || char === '\n' || char === '\r')) {
      row.push(field.trim());
      field = '';
      if (char !== delimiter) {
        rows.push(row);
        row = [];
        if (char === '\r' && text[i + 1] === '\n') i++;
      }
    } else {
      field += char;
    }
  }
  if (quoted) return null;
  if (field || row.length) rows.push([...row, field.trim()]);
  return rows.filter(cells => cells.some(Boolean));
}

const germanHeader = /^(de|deutsch|german|übersetzung)$/i;
const foreignHeader = /^(en|fr|english|englisch|français|french|französisch|wort|vokabel|grundform|infinitive)$/i;

export function tablePairs(text, extension) {
  if (!['csv','tsv'].includes(extension)) return [];
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0];
  const delimiters = extension === 'tsv' ? ['\t'] : firstLine.includes(';') ? [';', ','] : [',', ';'];
  for (const delimiter of delimiters) {
    const rows = tableRows(text.replace(/^\uFEFF/, ''), delimiter);
    if (!rows?.length) continue;
    const pairs = pairsFromRows(rows);
    if (pairs.length) return pairs;
  }
  return [];
}

export function pairsFromRows(rows) {
  if (!rows.length) return [];
  const foreign = rows[0].findIndex(value => foreignHeader.test(value));
  const german = rows[0].findIndex(value => germanHeader.test(value));
  const header = foreign >= 0 && german >= 0;
  const data = header ? rows.slice(1) : rows;
  if (!data.length) return [];
  if (header && data.every(row => row[foreign] && row[german])) {
    return data.map(row => [
      foreign === 0 && german === 3 && row[1] && row[2] ? row.slice(0,3).join(' – ') : row[foreign],
      row[german]
    ]);
  }
  if (data.every(row => row.length === 2 && row.every(Boolean))) return data;
  if (!header && data.every(row => row.length === 4 && row.every(Boolean))) {
    return data.map(row => [row.slice(0, 3).join(' – '), row[3]]);
  }
  return [];
}
