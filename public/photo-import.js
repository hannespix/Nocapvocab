import {parsePairs} from './learning-core.js';
import {DOCUMENT_TYPES, FILE_SIZE_LIMIT, extensionOf, isTableText, tablePairs} from './import-files.js';
import {matchIndex, pairKey} from './word-management.js';

export function initImport({getDB, hasSession}) {
  const $ = id => document.getElementById(id);
  const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
  const tabs = [...document.querySelectorAll('[data-import-method]')];
  const buttons = ['scan','takephoto','pickphoto','pickdocument','analyzetext','editastext','selectreview','clearreview'];
  let mode = 'photo', review = null, busy = false, previewUrl = null, selectedPhoto = null;
  let source = {type:'text', name:''};
  let generation = 0, abort = null;

  function status(message, error = false) {
    $('scanstatus').textContent = message;
    $('scanstatus').classList.toggle('scan-error', error);
  }

  function renderMode() {
    for (const tab of tabs) {
      tab.classList.toggle('active', tab.dataset.importMethod === mode);
      tab.setAttribute('aria-pressed', String(tab.dataset.importMethod === mode));
    }
    show('photoentry', mode === 'photo');
    show('documententry', mode === 'file');
    show('manualentry', mode === 'text' && !review);
  }

  function setBusy(value) {
    busy = value;
    for (const id of buttons) $(id).disabled = busy;
    for (const tab of tabs) tab.disabled = busy;
    $('language').disabled = busy || hasSession();
    $('pairs').disabled = busy;
    refreshMatches();
  }

  function getPairs() {
    return review ? review.filter(row => row.check.checked && row.en.value.trim() && row.de.value.trim())
      .map(row => [row.en.value.trim(), row.de.value.trim(),
        row.en.value === row.original.en && row.de.value === row.original.de ? row.original.topic : '']) : parsePairs($('pairs').value).pairs;
  }

  function refreshMatches() {
    const db = getDB();
    if (!db) return;
    const match = matchIndex(db.words, db.settings.language);
    const seen = new Set();
    let duplicates = 0, similar = 0;
    const describe = (en, de) => {
      if (!en.trim() || !de.trim()) return '';
      const key = pairKey(en, de);
      if (seen.has(key)) {
        duplicates++;
        return 'Doppelt in der Vorschau';
      }
      seen.add(key);
      const result = match.find(en, de);
      if (result.type === 'exact') {
        duplicates++;
        return 'Schon gespeichert · ' + result.word.lesson;
      }
      if (result.type === 'similar') {
        similar++;
        return 'Ähnlicher Eintrag · ' + result.word.en + ' / ' + result.word.de;
      }
      return '';
    };
    if (review) {
      const complete = review.filter(row => row.en.value.trim() && row.de.value.trim());
      $('selectreview').textContent = complete.length && complete.every(row => row.check.checked)
        ? 'Alle abwählen' : 'Alle vollständigen auswählen';
      for (const row of review) {
        row.badge.textContent = describe(row.en.value, row.de.value);
        row.badge.hidden = !row.badge.textContent;
      }
    } else {
      const parsed = parsePairs($('pairs').value);
      for (const [en, de] of parsed.pairs) describe(en, de);
      $('textmatches').textContent = $('pairs').value.trim() ? [
        parsed.pairs.length + ' Wortpaare',
        duplicates ? duplicates + ' bereits vorhanden oder doppelt' : '',
        similar ? similar + ' ähnlich' : '',
        parsed.invalid.length ? parsed.invalid.length + ' Zeilen ohne Wortpaar' : ''
      ].filter(Boolean).join(' · ') : '';
    }
    $('save').disabled = busy || !getPairs().length;
  }

  function clearReview() {
    review = null;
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
    source = {type:'text', name:''};
    hidePhoto();
    $('pairs').value = '';
    $('importname').value = '';
    show('signinbox', false);
    clearReview();
    status('');
    setBusy(false);
  }

  function renderReview(result, file) {
    if (!result.pairs.length) {
      status('Keine geeigneten Wortpaare gefunden. Probiere einen kürzeren Ausschnitt oder füge Text ein.', true);
      const warnings = result.warnings || [];
      $('scanwarnings').textContent = warnings.join(' ');
      show('scanwarnings', !!warnings.length);
      return;
    }
    source = file;
    $('pairs').value = '';
    review = [];
    const warnings = result.warnings || [];
    $('scanwarnings').textContent = warnings.join(' ');
    show('scanwarnings', !!warnings.length);
    $('review').replaceChildren();
    show('reviewwrap', true);
    for (const [index, pair] of result.pairs.entries()) {
      const row = document.createElement('article');
      row.className = 'review-row' + (pair.uncertain ? ' uncertain' : '');
      const heading = document.createElement('label');
      heading.className = 'review-select';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = !pair.uncertain && !!pair.en && !!pair.de;
      const title = document.createElement('span');
      title.textContent = pair.uncertain ? 'Bitte prüfen' : 'Übernehmen';
      heading.append(check, title);
      const fields = document.createElement('div');
      fields.className = 'review-fields';
      const language = getDB().settings.language === 'fr' ? 'Französisch' : 'Englisch';
      const inputs = ['en','de'].map(side => {
        const label = document.createElement('label');
        const caption = side === 'en' ? language : 'Deutsch';
        label.textContent = caption;
        const input = document.createElement('input');
        input.value = pair[side];
        input.maxLength = 500;
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-label', caption + ' Wortpaar ' + (index + 1));
        input.oninput = refreshMatches;
        label.append(input);
        fields.append(label);
        return input;
      });
      const badge = document.createElement('span');
      badge.className = 'import-match';
      row.append(heading, fields, badge);
      if (pair.note || pair.topic) {
        const note = document.createElement('p');
        note.className = 'hint';
        note.textContent = [pair.note, pair.topic ? 'Thema: ' + pair.topic : ''].filter(Boolean).join(' · ');
        row.append(note);
      }
      check.onchange = refreshMatches;
      $('review').append(row);
      review.push({check, en:inputs[0], de:inputs[1], badge, original:pair});
    }
    const uncertain = result.pairs.filter(pair => pair.uncertain).length;
    $('reviewtitle').textContent = result.pairs.length + ' Wortpaare prüfen';
    renderMode();
    status((file.name ? file.name + ' · ' : '') + result.pairs.length + ' Wortpaare gefunden.' +
      (uncertain ? ' ' + uncertain + ' unsichere zunächst abgewählt.' : ''));
    refreshMatches();
  }

  async function mayUseAI(signal) {
    const response = await fetch('/api/scan/status', {cache:'no-store', signal});
    if (!response.ok) throw Error('Für die KI-Analyse brauchst du eine Internetverbindung.');
    const info = await response.json();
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
      await work(controller.signal, () => token === generation);
    } catch (error) {
      if (token === generation) {
        status(error.name === 'TimeoutError' ? 'Die Analyse dauert zu lange. Bitte verwende einen kleineren Ausschnitt.' :
          error.message || 'Die Vorlage konnte nicht gelesen werden.', true);
      }
    } finally {
      if (token === generation) {
        abort = null;
        setBusy(false);
      }
    }
  }

  async function recognize(input, signal) {
    await mayUseAI(AbortSignal.any([signal, AbortSignal.timeout(10000)]));
    const response = await fetch('/api/scan', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...input, language:getDB().settings.language}),
      signal:AbortSignal.any([signal, AbortSignal.timeout(75000)])
    });
    const result = await response.json();
    if (response.status === 401) show('signinbox', true);
    if (!response.ok || !Array.isArray(result.pairs)) throw Error(result.message || 'Die Analyse konnte nicht abgeschlossen werden.');
    return result;
  }

  function replaceDraft() {
    return (!review && !$('pairs').value.trim()) ||
      confirm('Die neue Vorlage ersetzt deinen noch nicht gespeicherten Entwurf. Fortfahren?');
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
    if (!selectedPhoto) return;
    const {file, type} = selectedPhoto;
    withImport(async (signal, active) => {
      let image;
      try { image = await imageData(file); }
      catch { throw Error('Dieses Bild konnte nicht gelesen werden. Bitte JPG, PNG oder WebP verwenden.'); }
      const result = await recognize({image}, signal);
      if (active()) renderReview(result, {type, name:file.name});
    }, 'Bild wird gelesen …');
  }

  function selectPhoto(file, type) {
    if (!file || file.size > 25 * 1024 * 1024) {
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

  function selectDocument(file) {
    if (!file || busy) return;
    const extension = extensionOf(file.name);
    if (file.type.startsWith('image/') || ['jpg','jpeg','png','webp','heic','avif','gif'].includes(extension)) {
      selectPhoto(file, 'file');
      return;
    }
    if (!Object.hasOwn(DOCUMENT_TYPES, extension)) {
      status('Dieses Format wird noch nicht unterstützt. Speichere es als PDF oder füge den Text ein.', true);
      return;
    }
    if (file.size > FILE_SIZE_LIMIT || !file.size) {
      status('Bitte eine Datei mit Inhalt unter 3 MB auswählen. Große PDFs kannst du in Seitenbereiche aufteilen.', true);
      return;
    }
    if (!replaceDraft()) return;
    const suggest = $('documentsuggest').checked;
    withImport(async (signal, active) => {
      if (isTableText(extension)) {
        const text = await file.text();
        const delimitedPairs = tablePairs(text, extension);
        const parsed = delimitedPairs.length ? {pairs:delimitedPairs, invalid:[]} :
          (extension === 'csv' || extension === 'tsv' ? {pairs:[], invalid:[]} : parsePairs(text));
        if (parsed.pairs.length && !parsed.invalid.length) {
          if (!active()) return;
          const pairs = parsed.pairs.slice(0, 500).map(([en, de]) => ({en:en.slice(0,500), de:de.slice(0,500), uncertain:false}));
          renderReview({pairs, warnings:parsed.pairs.length > 500 ? ['Die Vorschau enthält die ersten 500 Paare. Teile längere Listen in kleinere Dateien.'] : []}, {type:'file', name:file.name});
          return;
        }
      }
      const encoded = await base64(file);
      if (!active()) return;
      const result = await recognize({document:{extension, base64:encoded}, suggest}, signal);
      if (active()) renderReview(result, {type:'file', name:file.name});
    }, 'Datei wird gelesen …');
  }

  function useFileInput(id, callback) {
    $(id).onchange = event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file && !busy) callback(file);
    };
  }

  for (const tab of tabs) tab.onclick = () => {
    mode = tab.dataset.importMethod;
    renderMode();
  };
  $('takephoto').onclick = () => $('camera').click();
  $('pickphoto').onclick = () => $('photo').click();
  $('pickdocument').onclick = () => $('documentfile').click();
  $('scan').onclick = scanPhoto;
  useFileInput('camera', file => selectPhoto(file, 'photo'));
  useFileInput('photo', file => selectPhoto(file, 'photo'));
  useFileInput('documentfile', selectDocument);
  $('pairs').oninput = refreshMatches;
  $('analyzetext').onclick = () => {
    const text = $('pairs').value.trim();
    if (!text) return $('pairs').focus();
    if (text.length > 30_000) return status('Bitte höchstens 30.000 Zeichen auf einmal analysieren.', true);
    withImport(async (signal, active) => {
      const result = await recognize({text, suggest:true}, signal);
      if (active()) renderReview(result, {type:'text', name:''});
    }, 'Text wird gelesen …');
  };
  $('selectreview').onclick = () => {
    if (!review) return;
    const complete = review.filter(row => row.en.value.trim() && row.de.value.trim());
    const allSelected = complete.every(row => row.check.checked);
    for (const row of complete) row.check.checked = !allSelected;
    refreshMatches();
  };
  $('clearreview').onclick = () => {
    if (!confirm('Die noch nicht gespeicherte Vorschau verwerfen?')) return;
    reset();
  };
  $('editastext').onclick = () => {
    const text = getPairs().map(pair => pair.slice(0, 2).join(' ; ')).join('\n');
    mode = 'text';
    $('pairs').value = text;
    clearReview();
    $('pairs').focus();
  };

  renderMode();
  return {
    reset, refreshMatches, source:() => source, isBusy:() => busy, hasReview:() => !!review,
    getPairs, hasDraft:() => !!review || !!$('pairs').value.trim()
  };
}
