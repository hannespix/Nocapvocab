import {apiFetch} from './platform.js';
import {parsePairs} from './learning-core.js';
import {DOCUMENT_TYPES, FILE_SIZE_LIMIT, BULK_FILE_LIMIT, IMPORT_CONCURRENCY, extensionOf, isTableText, tablePairs} from './import-files.js';
import {isModernOffice, officeSections, pdfImportParts, pdfSections, textSections} from './bulk-import.js';
import {handwritingSuggestions, matchIndex, pairKey} from './word-management.js';

const PAGE_SIZE = 24;
export function selectSafeRows(rows) {
  for(const row of rows)if(!row.original.uncertain)row.checked=!!(row.en.trim()&&row.de.trim());
}
export function importSelection(rows, index) {
  const selected=new Set();
  let added=0, reused=0, duplicates=0;
  for(const row of rows){
    if(!row.checked||!row.en.trim()||!row.de.trim())continue;
    const key=pairKey(row.en,row.de);
    if(selected.has(key)){duplicates++;continue;}
    selected.add(key);
    if(index.find(row.en,row.de).type==='exact')reused++;
    else added++;
  }
  return {added,reused,duplicates,total:selected.size};
}
const asRows = pairs => pairs.map(([en,de]) => ({en,de,uncertain:false}));
const wait = (milliseconds, signal) => new Promise((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, milliseconds);
  signal.addEventListener('abort', stop, {once:true});
  if (signal.aborted) stop();
});

export function initImport({getDB, hasSession, aiEnabled}) {
  const $ = id => document.getElementById(id);
  const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
  const tabs = [...document.querySelectorAll('[data-import-method]')];
  const kinds = [...document.querySelectorAll('[data-photo-kind]')];
  const buttons = ['scan','takephoto','pickphoto','pickdocument','analyzetext','editastext','selectreview','clearreview','selectuncertain','clearselection'];
  let mode = 'photo', photoKind = 'list', review = null, reviewPage = 0, visibleRows = [];
  let busy = false, previewUrl = null, selectedPhoto = null, pending = null, completed = false;
  let skippedLines = [];
  let source = {type:'text', name:''};
  let generation = 0, abort = null;

  function focusStep(id) {
    if ($('import').classList.contains('hidden')) return;
    $(id).focus({preventScroll:true});
    $(id).scrollIntoView({block:'nearest'});
  }

  function status(message, error = false) {
    $('scanstatus').textContent = message;
    $('scanstatus').classList.toggle('scan-error', error);
  }

  function renderMode() {
    const ai=aiEnabled();
    if(!ai&&mode==='photo')mode='text';
    tabs.find(tab=>tab.dataset.importMethod==='photo').hidden=!ai;
    $('analyzetext').hidden=!ai;
    $('documentsuggest').closest('label').hidden=!ai;
    for (const [items,key,value] of [[tabs,'importMethod',mode],[kinds,'photoKind',photoKind]]) {
      for (const item of items) {
        item.classList.toggle('active', item.dataset[key] === value);
        item.setAttribute('aria-pressed', String(item.dataset[key] === value));
      }
    }
    const learningLanguage = getDB()?.settings.language === 'fr' ? 'französische' : 'englische';
    $('photointro').textContent = photoKind === 'book'
      ? 'Fotografiere eine '+learningLanguage+' Buchseite.'
      : 'Fotografiere eine Liste mit Wortpaaren.';
    show('importsource', !review && !pending && !completed);
    show('importdone', completed);
    show('photoentry', mode === 'photo');
    show('documententry', mode === 'file');
    show('manualentry', mode === 'text');
    [...$('importsteps').children].forEach((step, index) => {
      const active = completed ? 2 : review ? 1 : 0;
      if (index === active) step.setAttribute('aria-current','step');
      else step.removeAttribute('aria-current');
      step.classList.toggle('done',index < active);
    });
  }

  function renderProgress() {
    renderMode();
    show('stopbulk', busy && !!pending);
    show('resumebulk', !busy && !!pending);
    show('reviewpartial', !busy && !!pending?.results.size);
    show('discardbulk', !busy && !!pending);
  }

  function setBusy(value) {
    busy = value;
    for (const id of buttons) $(id).disabled = busy;
    for (const tab of [...tabs, ...kinds]) tab.disabled = busy;
    $('language').disabled = busy || hasSession();
    $('pairs').disabled = busy;
    renderProgress();
    refreshMatches();
  }

  function getPairs() {
    return review ? review.filter(row => row.checked && row.en.trim() && row.de.trim())
      .map(row => {
        const unchanged = row.en === row.original.en && row.de === row.original.de;
        return [row.en.trim(), row.de.trim(), unchanged ? row.original.topic : '',
          unchanged && source.type === 'book' && !row.original.uncertain ? row.original.note : ''];
      }) : parsePairs($('pairs').value).pairs;
  }

  function refreshMatches() {
    const db = getDB();
    if (!db) return;
    renderMode();
    const match = matchIndex(db.words, db.settings.language);
    const seen = new Set();
    let duplicates = 0, similar = 0;
    const describe = (en, de) => {
      if (!en.trim() || !de.trim()) return '';
      const key = pairKey(en, de);
      if (seen.has(key)) { duplicates++; return 'Doppelt in der Vorschau'; }
      seen.add(key);
      const result = match.find(en, de);
      if (result.type === 'exact') { duplicates++; return 'Schon gespeichert · ' + result.word.lesson; }
      if (result.type === 'similar') { similar++; return 'Ähnlicher Eintrag · ' + result.word.en + ' / ' + result.word.de; }
      return '';
    };
    let selected;
    if (review) {
      for (const row of review) row.match = describe(row.en, row.de);
      for (const {row,badge,checkbox} of visibleRows) {
        badge.textContent = row.match;
        badge.hidden = !row.match;
        checkbox.checked = row.checked;
      }
      const counts = importSelection(review,match);
      selected=counts.total;
      const uncertain=review.filter(row=>row.original.uncertain&&!row.checked).length;
      const complete=review.filter(row=>row.original.uncertain&&!row.checked&&row.en.trim()&&row.de.trim()).length;
      $('reviewstats').textContent=[counts.added+' neu',counts.reused?counts.reused+' vorhanden':'',
        counts.duplicates?counts.duplicates+' doppelt ausgewählt':'',uncertain?uncertain+' unsichere offen':'',
        similar?similar+' ähnlich':''].filter(Boolean).join(' · ');
      $('uncertainfilter').querySelector('span').textContent='Nur unsichere ('+review.filter(row=>row.original.uncertain).length+')';
      $('selectuncertain').textContent=complete+' unsichere übernehmen …';
      $('selectuncertain').disabled=!complete||busy;
      $('clearselection').disabled=!selected||busy;
      $('save').querySelector('span').textContent=counts.added
        ?counts.added+(counts.added===1?' neues Wort speichern':' neue Wörter speichern')
        :counts.reused?counts.reused+(counts.reused===1?' vorhandenes Wort übernehmen':' vorhandene Wörter übernehmen'):'Wörter speichern';
    } else {
      const parsed = parsePairs($('pairs').value);
      selected = parsed.pairs.length;
      for (const [en,de] of parsed.pairs) describe(en, de);
      $('textmatches').textContent = $('pairs').value.trim() ? [
        parsed.pairs.length + ' Wortpaare',
        duplicates ? duplicates + ' bereits vorhanden oder doppelt' : '',
        similar ? similar + ' ähnlich' : '',
        parsed.invalid.length ? parsed.invalid.length + ' Zeilen ohne Wortpaar' : ''
      ].filter(Boolean).join(' · ') : '';
    }
    $('reviewtext').disabled = busy || !selected;
    $('analyzetext').disabled = busy || !$('pairs').value.trim();
    $('save').disabled = busy || !review || !!pending || !selected;

  }

  function clearReview() {
    review = null;
    visibleRows = [];
    $('review').replaceChildren();
    $('scanwarnings').textContent = '';
    show('scanwarnings', false);
    show('reviewwrap', false);
    renderMode();
    refreshMatches();
  }

  function hidePhoto() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    selectedPhoto = null;
    $('preview').removeAttribute('src');
    show('preview', false);
    show('scan', false);
  }

  function reset() {
    generation++;
    abort?.abort();
    pending = null;
    completed = false;
    skippedLines = [];
    source = {type:'text', name:''};
    hidePhoto();
    $('pairs').value = '';
    $('importname').value = '';
    $('saved').textContent = '';
    $('saveerror').textContent = '';
    show('learnimported', false);
    $('learnimported').disabled = false;
    delete $('importcards').dataset.entry;
    show('importcards', false);
    show('signinbox', false);
    clearReview();
    status('');
    setBusy(false);
  }

  function saveComplete() {
    reset();
    completed = true;
    renderMode();
    focusStep('importdonetitle');
  }

  function renderRows() {
    const filtered = $('onlyuncertain').checked ? review.filter(row => row.original.uncertain) : review;
    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    reviewPage = Math.min(reviewPage, pageCount - 1);
    const offset = reviewPage * PAGE_SIZE;
    const language = getDB().settings.language === 'fr' ? 'Französisch' : 'Englisch';
    const fragment = document.createDocumentFragment();
    visibleRows = [];
    for (const row of filtered.slice(offset, offset+PAGE_SIZE)) {
      const {original,index} = row;
      const card = document.createElement('article');
      card.className = 'review-row' + (original.uncertain ? ' uncertain' : '');
      const heading = document.createElement('label');
      heading.className = 'review-select';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = row.checked;
      checkbox.onchange = () => { row.checked = checkbox.checked; refreshMatches(); };
      heading.append(checkbox, original.uncertain ? 'Bitte prüfen' : 'Übernehmen');
      const fields = document.createElement('div');
      fields.className = 'review-fields';
      for (const side of ['en','de']) {
        const label = document.createElement('label');
        const caption = side === 'en' ? language : 'Deutsch';
        label.textContent = caption;
        const input = document.createElement('input');
        input.value = row[side];
        input.maxLength = 500;
        input.autocomplete = 'off';
        input.lang = side === 'de' ? 'de-DE' : language === 'Französisch' ? 'fr-FR' : 'en-GB';
        input.spellcheck = original.uncertain;
        input.setAttribute('aria-label', caption + ' Wortpaar ' + (index + 1));
        input.oninput = () => { row[side] = input.value; refreshMatches(); };
        label.append(input);
        fields.append(label);
      }
      const badge = document.createElement('span');
      badge.className = 'import-match';
      card.append(heading, fields, badge);
      if(original.uncertain){
        const checkHint=document.createElement('p');
        checkHint.className='hint';
        checkHint.textContent='Unsicherer Vorschlag · am Original prüfen';
        card.append(checkHint);
      }
      if(source.type==='book'||original.note){
        const suggestion=document.createElement('small');
        suggestion.className='hint';suggestion.textContent='KI-Vorschlag';
        card.append(suggestion);
      }
      if (original.note || original.topic) {
        const note = document.createElement('p');
        note.className = 'hint';
        const example = source.type === 'book' && !original.uncertain && original.note ? 'Beispiel: ' + original.note : original.note;
        note.textContent = [example, original.topic ? 'Thema: ' + original.topic : ''].filter(Boolean).join(' · ');
        card.append(note);
      }
      fragment.append(card);
      visibleRows.push({row,badge,checkbox});
    }
    $('review').replaceChildren(fragment);
    show('reviewpages', pageCount > 1);
    $('reviewpage').textContent = 'Seite ' + (reviewPage + 1) + ' von ' + pageCount;
    $('reviewprev').disabled = reviewPage === 0;
    $('reviewnext').disabled = reviewPage === pageCount - 1;
    refreshMatches();
  }

  function renderReview(result, file) {
    const warnings = result.warnings || [];
    $('scanwarnings').textContent = warnings.join(' ');
    show('scanwarnings', !!warnings.length);
    if (!result.pairs.length) {
      status('Keine geeigneten Wortpaare gefunden. Prüfe die Bildqualität beziehungsweise die Lernsprache.', true);
      return;
    }
    source = file;
    $('pairs').value = '';
    review = result.pairs.map((original,index) => ({original,index,en:original.en,de:original.de,
      checked:!original.uncertain && !!original.en && !!original.de}));
    reviewPage = 0;
    const uncertain = result.pairs.filter(pair => pair.uncertain).length;
    $('onlyuncertain').checked = false;
    show('uncertainfilter', !!uncertain);
    show('selectuncertain',!!uncertain);
    show('reviewsource',!!previewUrl&&!!uncertain);
    if(previewUrl&&uncertain)$('reviewsourceimage').src=previewUrl;
    else $('reviewsourceimage').removeAttribute('src');
    show('reviewwrap', true);
    $('reviewtitle').textContent = result.pairs.length.toLocaleString('de-DE') + ' Wortpaare prüfen';
    renderMode();
    renderRows();
    status(uncertain ? uncertain + ' unsichere Wortpaare sind abgewählt.' : '');
    focusStep('reviewtitle');
  }

  async function mayUseAI(signal) {
    if(!aiEnabled())throw Error('Auf diesem Gerät kannst du Vokabellisten als Text oder Tabelle einfügen.');
    const response = await apiFetch('/api/scan/status', {cache:'no-store',
      signal:AbortSignal.any([signal, AbortSignal.timeout(10000)])});
    if (!response.ok) throw Error('Für die KI-Analyse brauchst du eine Internetverbindung.');
    const info = await response.json();
    signal.throwIfAborted();
    show('signinbox', !info.authenticated);
    if (!info.authenticated) throw Error('Für die KI-Analyse bitte mit ChatGPT anmelden.');
    if (!info.configured) throw Error('Die KI-Analyse ist gerade nicht verfügbar.');
  }

  async function withImport(work, message) {
    if (busy) return;
    const token = ++generation;
    const controller = new AbortController();
    abort = controller;
    setBusy(true);
    status(message);
    try {
      await work(controller.signal);
    } catch (error) {
      if (token === generation) {
        if (pending) {
          const count = pending.results.size;
          status((controller.signal.aborted ? 'Import pausiert.' : error.message || 'Import unterbrochen.') +
            ' ' + count + ' Wortpaare sind zur Prüfung bereit.', !controller.signal.aborted);
        } else {
          status(error.name === 'TimeoutError' ? 'Die Analyse dauerte zu lange. Bitte erneut versuchen.' :
            error.message || 'Die Vorlage konnte nicht gelesen werden.', true);
        }
      }
    } finally {
      if (token === generation) {
        abort = null;
        setBusy(false);
      }
    }
  }

  async function recognize(input, signal) {
    const response = await apiFetch('/api/scan', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...input, language:getDB().settings.language}),
      signal:AbortSignal.any([signal, AbortSignal.timeout(75000)])
    });
    const result = await response.json();
    signal.throwIfAborted();
    if (response.status === 401) show('signinbox', true);
    if (!response.ok || !Array.isArray(result.pairs)) {
      throw Object.assign(Error(result.message || 'Die Analyse konnte nicht abgeschlossen werden.'), {
        code:result.error, split:['incomplete','recognition_timeout'].includes(result.error),
        retryAfter:Number(response.headers.get('Retry-After')) || 0
      });
    }
    return result;
  }

  function replaceDraft() {
    if ((review || pending || $('pairs').value.trim()) &&
      !confirm('Die neue Vorlage ersetzt deinen noch nicht gespeicherten Entwurf. Fortfahren?')) return false;
    pending = null;
    renderProgress();
    return true;
  }

  async function imageData(file) {
    const image = new Image();
    const uri = URL.createObjectURL(file);
    try {
      image.src = uri;
      await image.decode();
      const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', .88);
      if (data.length <= 4_000_000) return data;
      const reduced = canvas.toDataURL('image/jpeg', .7);
      if (reduced.length <= 4_000_000) return reduced;
      throw Error('Bitte einen kleineren Bildausschnitt verwenden.');
    } finally {
      URL.revokeObjectURL(uri);
    }
  }

  function base64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(Error('Die Datei konnte nicht geöffnet werden.'));
      reader.readAsDataURL(file);
    });
  }

  function scanPhoto() {
    if (!selectedPhoto || busy) return;
    const {file, type} = selectedPhoto;
    const book = type === 'photo' && photoKind === 'book';
    withImport(async signal => {
      await mayUseAI(signal);
      let image;
      try { image = await imageData(file); }
      catch { throw Error('Dieses Bild konnte nicht gelesen werden. Bitte JPG, PNG oder WebP verwenden.'); }
      signal.throwIfAborted();
      const result = await recognize({image,book}, signal);
      if (!book) result.pairs = handwritingSuggestions(result.pairs,getDB().words,getDB().settings.language);
      renderReview(result, {type:book ? 'book' : type, name:book ? 'Buchseite vom ' + new Date().toLocaleDateString('de-DE') : file.name});
    }, book ? 'Die KI liest die Buchseite und übersetzt die Wörter im Kontext …' : 'Bild wird gelesen …');
  }

  function selectPhoto(file, type) {
    if (!file || file.size > BULK_FILE_LIMIT) {
      status('Bitte ein Bild unter 25 MB auswählen.', true);
      return;
    }
    if (!replaceDraft()) return;
    hidePhoto();
    selectedPhoto = {file, type};
    previewUrl = URL.createObjectURL(file);
    $('preview').src = previewUrl;
    show('preview', mode === 'photo');
    show('scan', mode === 'photo');
    scanPhoto();
  }

  function compareOrder(one,two) {
    for(let i=0;i<Math.min(one.length,two.length);i++)if(one[i]!==two[i])return one[i]-two[i];
    return one.length-two.length;
  }

  function addResults(batch, pairs, order) {
    for (const [index,pair] of pairs.entries()) {
      const key = pairKey(pair.en,pair.de);
      const existing = batch.results.get(key);
      const position = [...order,index];
      if (!existing || existing.pair.uncertain && !pair.uncertain ||
          existing.pair.uncertain === pair.uncertain && compareOrder(position,existing.position)<0) {
        batch.results.set(key,{pair,position});
      }
    }
  }

  function finishBulk(partial = false) {
    const batch = pending;
    pending = null;
    const warnings = [...batch.warnings].slice(0, 4);
    if (batch.missing.length) warnings.unshift('Bitte prüfe ' + batch.missing.length + ' Abschnitt(e). Keine vollständigen Ergebnisse für ' +
      batch.missing.slice(0, 6).join(', ') + (batch.missing.length > 6 ? ' und weitere.' : '.'));
    if (partial) warnings.unshift('Teilimport. ' + batch.parts.length + ' Abschnitt(e) wurden noch nicht verarbeitet.');
    const pairs = [...batch.results.values()].sort((a,b) => compareOrder(a.position,b.position)).map(result => result.pair);
    renderProgress();
    renderReview({pairs,warnings}, batch.file);
  }

  async function analyzeSection(section, batch, signal) {
    const input = section.text !== undefined ? {text:section.text}
      : {document:{extension:section.extension || 'pdf',base64:await base64(await section.read())}};
    signal.throwIfAborted();
    try {
      return await recognize({...input,suggest:batch.suggest},signal);
    } catch (error) {
      if (!error.retryAfter) throw error;
      status('Die KI ist ausgelastet. Der Import läuft gleich weiter …');
      await wait(Math.min(65,error.retryAfter+1)*1000,signal);
      return recognize({...input,suggest:batch.suggest},signal);
    }
  }

  async function processBulk(signal) {
    await mayUseAI(signal);
    const batch = pending;
    while (batch.parts.length) {
      signal.throwIfAborted();
      const wave = batch.parts.slice(0,IMPORT_CONCURRENCY);
      status(batch.completed + ' von ' + (batch.completed+batch.parts.length) + ' Abschnitten gelesen · ' +
        batch.results.size.toLocaleString('de-DE') + ' Wortpaare');
      const outcomes = await Promise.allSettled(wave.map(({section}) => analyzeSection(section,batch,signal)));
      const remaining = [];
      let failure;
      for (const [index,outcome] of outcomes.entries()) {
        const task = wave[index], {section,order} = task;
        const error = outcome.status === 'rejected' ? outcome.reason : null;
        const result = outcome.status === 'fulfilled' ? outcome.value : null;
        if (error && !error.split && error.code !== 'unreadable') {
          remaining.push(task);
          failure ||= error;
          continue;
        }
        if (result?.more || error?.split) {
          const subdivisions = section.split?.() || [];
          if (subdivisions.length) {
            remaining.push(...subdivisions.map((part,i) => ({section:part,order:[...order,i]})));
            continue;
          }
        }
        if (error || result?.more || result?.quality === 'unreadable' && section.read) batch.missing.push(section.label);
        if (result) {
          const pairs = section.read && (section.extension || 'pdf') === 'pdf'
            ? handwritingSuggestions(result.pairs,getDB().words,getDB().settings.language) : result.pairs;
          addResults(batch,pairs,order);
          for (const warning of result.warnings || []) batch.warnings.add(warning);
        }
        batch.completed++;
      }
      batch.parts = remaining.concat(batch.parts.slice(wave.length));
      signal.throwIfAborted();
      if (failure) throw failure;
    }
    finishBulk();
  }

  async function startBulk(parts, file, suggest, signal, localPairs = []) {
    pending = {parts:[],file,suggest,completed:0,results:new Map(),warnings:new Set(),missing:[]};
    addResults(pending,asRows(localPairs),[-1]);
    for (const [index,section] of parts.entries()) {
      if (section.pairs) {
        addResults(pending,asRows(section.pairs),[index]);
        pending.completed++;
      } else pending.parts.push({section,order:[index]});
    }
    if (!pending.parts.length) {
      finishBulk();
      return;
    }
    renderProgress();
    await processBulk(signal);
  }

  function selectDocument(file) {
    if (!file || busy) return;
    const extension = extensionOf(file.name);
    if (file.type.startsWith('image/') || ['jpg','jpeg','png','webp','heic','avif','gif'].includes(extension)) {
      selectPhoto(file,'file');
      return;
    }
    if (!Object.hasOwn(DOCUMENT_TYPES,extension)) {
      status('Dieses Format wird noch nicht unterstützt. Speichere es als PDF oder füge den Text ein.',true);
      return;
    }
    const manyParts = extension === 'pdf' || isTableText(extension) || isModernOffice(extension);
    if (!file.size || file.size > (manyParts ? BULK_FILE_LIMIT : FILE_SIZE_LIMIT)) {
      status(manyParts ? 'Bitte eine befüllte Datei bis 25 MB auswählen.' :
        'Ältere Office-Dateien über 6 MB kannst du als PDF oder in einem aktuellen Office-Format importieren.',true);
      return;
    }
    if (!replaceDraft()) return;
    const suggest = $('documentsuggest').checked;
    const origin = {type:'file',name:file.name};
    withImport(async signal => {
      if (isTableText(extension)) {
        const text = await file.text();
        const table = tablePairs(text,extension);
        const parsed = table.length ? {pairs:table,invalid:[]} :
          (extension === 'csv' || extension === 'tsv' ? {pairs:[],invalid:[]} : parsePairs(text));
        signal.throwIfAborted();
        if (parsed.pairs.length && !parsed.invalid.length) return renderReview({pairs:asRows(parsed.pairs)},origin);
        return startBulk(textSections(text),origin,suggest,signal);
      }
      if (extension === 'pdf') {
        const loadPdfLib = async () => (await import('/vendor/pdf-lib.js')).PDFDocument;
        const pdfjs = await import('/vendor/pdf-text.js').catch(() => null);
        if (pdfjs) pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf-text-worker.js';
        const parts = pdfjs ? await pdfImportParts(file,{pdfjs,loadPdfLib,language:getDB().settings.language,signal,
          onPage(page,total) { if (page === 1 || page % 10 === 0) status('PDF wird gelesen · Seite ' + page + ' von ' + total); }
        }) : await pdfSections(file,await loadPdfLib());
        signal.throwIfAborted();
        return startBulk(parts,origin,suggest,signal);
      }
      if (isModernOffice(extension)) {
        const office = await officeSections(file,extension,await import('/vendor/fflate.js'));
        signal.throwIfAborted();
        if (!office.pairs.length && !office.sections.length) {
          throw Error('Die Datei enthält keinen lesbaren Text. Für eingebettete Bilder kannst du sie als PDF importieren.');
        }
        return startBulk(office.sections,origin,suggest,signal,office.pairs);
      }
      return startBulk([{label:file.name,extension,read:()=>file}],origin,suggest,signal);
    }, 'Datei wird vorbereitet …');
  }

  function useFileInput(id, callback) {
    $(id).onchange = event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file && !busy) callback(file);
    };
  }

  for (const tab of tabs) tab.onclick = () => { mode = tab.dataset.importMethod; renderMode(); };
  for (const kind of kinds) kind.onclick = () => { photoKind = kind.dataset.photoKind; renderMode(); };
  $('takephoto').onclick = () => $('camera').click();
  $('pickphoto').onclick = () => $('photo').click();
  $('pickdocument').onclick = () => $('documentfile').click();
  $('scan').onclick = () => { if (!pending || replaceDraft()) scanPhoto(); };
  useFileInput('camera', file => selectPhoto(file,'photo'));
  useFileInput('photo', file => selectPhoto(file,'photo'));
  useFileInput('documentfile', selectDocument);
  $('pairs').oninput = refreshMatches;
  $('reviewtext').onclick = () => {
    const text = $('pairs').value;
    const parsed = parsePairs(text);
    if (!parsed.pairs.length) return;
    const lines = text.split(/\r?\n/);
    skippedLines = parsed.invalid.map(index => lines[index-1]);
    const warnings = skippedLines.length
      ? [skippedLines.length + (skippedLines.length === 1 ? ' Zeile' : ' Zeilen') + ' ohne Wortpaar. Öffne „Auswahl bearbeiten“, um den Text zu korrigieren.'] : [];
    renderReview({pairs:asRows(parsed.pairs), warnings}, {type:'text',name:''});
  };
  $('analyzetext').onclick = () => {
    const value = $('pairs').value.trim();
    if (!value) return $('pairs').focus();
    if (pending && !replaceDraft()) return;
    withImport(signal => startBulk(textSections(value),{type:'text',name:''},true,signal),'Text wird vorbereitet …');
  };
  $('stopbulk').onclick = () => abort?.abort();
  $('resumebulk').onclick = () => withImport(processBulk,'Import wird fortgesetzt …');
  $('reviewpartial').onclick = () => finishBulk(true);
  $('discardbulk').onclick = () => { if (confirm('Den laufenden Import verwerfen?')) reset(); };
  $('selectreview').onclick = () => {
    if (!review) return;
    selectSafeRows(review);
    refreshMatches();
  };
  $('clearselection').onclick=()=>{
    if(!review)return;
    for(const row of review)row.checked=false;
    refreshMatches();
  };
  $('selectuncertain').onclick=()=>{
    if(!review)return;
    const rows=review.filter(row=>row.original.uncertain&&!row.checked&&row.en.trim()&&row.de.trim());
    if(!rows.length||!confirm(rows.length+' unsichere Wortpaare übernehmen? Vergleiche sie zuerst mit der Vorlage.'))return;
    for(const row of rows)row.checked=true;
    refreshMatches();
  };
  $('onlyuncertain').onchange = () => { reviewPage = 0; renderRows(); };
  $('reviewprev').onclick = () => { if (reviewPage > 0) reviewPage--; renderRows(); };
  $('reviewnext').onclick = () => { reviewPage++; renderRows(); };
  $('clearreview').onclick = () => { if (confirm('Die noch nicht gespeicherte Vorschau verwerfen?')) reset(); };
  $('importagain').onclick = () => { reset(); focusStep('import-title'); };
  $('editastext').onclick = () => {
    if(review.some(row=>row.original.uncertain)&&!confirm('Nur deine ausgewählten Wortpaare und übersprungenen Textzeilen werden zum Bearbeiten übernommen. Fortfahren?'))return;
    const value = [...getPairs().map(pair => pair.slice(0,2).join(' ; ')), ...skippedLines].join('\n');
    mode = 'text';
    skippedLines = [];
    $('pairs').value = value;
    clearReview();
    $('pairs').focus();
  };

  renderMode();
  return {
    reset, saveComplete, refreshMatches, source:() => source, isBusy:() => busy, hasReview:() => !!review,
    getPairs, hasDraft:() => !!review || !!pending || !!$('pairs').value.trim()
  };
}
