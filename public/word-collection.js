import {audioAction} from './pronunciation.js';
import {normalize, isDifficult, openSessions} from './learning-core.js';
import {duplicateGroups, removeCollectionWords, removeTestWords, mergeWordDuplicates, undoWordImport, retainWords, retainTest} from './word-management.js';
import {openWordActions, uiIcon} from './navigation.js';

const WORDS_PER_PAGE = 100;

export function initWordCollection({getDB, getWords, getTests, persist, render, navigate, toast, decision, editWord, openWordInfo, importCardProgress, prepareImportCards, speak, printWords}) {
  const $ = id => document.getElementById(id);
  const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
  const element = (tag, value, className) => {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  };
  const button = (value, name, handler) => {
    const node = element('button', '', 'text-button');
    node.append(uiIcon(name), value);
    node.type = 'button';
    node.onclick = handler;
    return node;
  };
  const selected = new Set();
  let selecting = false;
  let wordLimit = WORDS_PER_PAGE;
  const currentImports = () => getDB().imports.filter(entry => entry.language === getDB().settings.language);
  const count = n => n + (n === 1 ? ' Wort' : ' Wörter');

  function fillOptions(id, empty, options) {
    const select = $(id);
    const previous = select.value;
    select.replaceChildren(new Option(empty, ''), ...options.map(row => new Option(row.name, row.id)));
    select.value = options.some(row => row.id === previous) ? previous : '';
  }

  function visibleWords() {
    const db = getDB();
    const words = getWords();
    const query = normalize($('wordsearch').value);
    const lesson = $('filter').value;
    const topic = $('wordtopic').value;
    const importId = $('wordimport').value;
    const testId = $('wordtest').value;
    const imported = importId ? new Set(db.imports.find(entry => entry.id === importId)?.wordIds) : null;
    const tested = testId ? new Set(db.tests.find(test => test.id === testId)?.wordIds) : null;
    const duplicates = $('wordduplicates').checked ? new Set(duplicateGroups(words).flatMap(group => group.map(word => word.id))) : null;
    return words.filter(word =>
      (!lesson || word.lesson === lesson) && (!topic || word.topic === topic) &&
      (!imported || imported.has(word.id)) && (!tested || tested.has(word.id)) &&
      (!duplicates || duplicates.has(word.id)) &&
      (!query || normalize([word.en, word.de, word.lesson, word.topic, ...word.aliases.en, ...word.aliases.de].join(' ')).includes(query))
    );
  }

  function updateSelection(words = visibleWords()) {
    const visibleSelected = words.filter(word => selected.has(word.id)).length;
    $('wordselect').setAttribute('aria-pressed', String(selecting));
    $('wordselect').querySelector('span').textContent = selecting ? 'Fertig' : 'Auswählen';
    show('wordbatchbar', selecting);
    $('wordselectedcount').textContent = count(selected.size) + ' ausgewählt' +
      (selected.size > visibleSelected ? ' · ' + (selected.size - visibleSelected) + ' außerhalb des Filters' : '');
    $('applywordbatch').disabled = !selected.size;
    $('wordbatchprint').disabled = !selected.size;
    $('wordprint').disabled = !words.length && !selected.size;
    $('selectvisiblewords').disabled = !words.length;
    $('selectvisiblewords').querySelector('span').textContent = words.length && visibleSelected === words.length ? 'Im Filter abwählen' : 'Alle im Filter';
  }

  function renderWords() {
    const db = getDB();
    fillOptions('wordtest', 'Alle Tests', getTests());
    fillOptions('wordimport', 'Alle Importe', currentImports());
    const words = visibleWords();
    const ids = new Set(getWords().map(word => word.id));
    for (const id of selected) if (!ids.has(id)) selected.delete(id);
    const filters = ['filter','wordtopic','wordtest','wordimport'].map(id => $(id).value ? $(id).selectedOptions[0]?.text : '').filter(Boolean);
    if ($('wordduplicates').checked) filters.push('Dubletten');
    $('listcount').textContent = count(words.length);
    $('menucollectionhint').textContent = [...filters, count(words.length)].join(' · ');
    $('wordfiltersummary').textContent = filters.length ? 'Filter · ' + filters.length + ' aktiv' : 'Filter';
    updateSelection(words);

    const list = $('wordlist');
    list.classList.toggle('selecting', selecting);
    list.replaceChildren();
    if (!words.length) list.append(element('p', 'Keine passenden Wörter.', 'empty-state'));
    for (const word of words.slice(0,wordLimit)) {
      const row = element('article', '', 'word-row');
      const edit = element('button', '', 'word-edit');
      edit.append(element('strong', word.en), element('small', word.lesson + (word.topic ? ' · ' + word.topic : '')));
      edit.setAttribute('aria-label', selecting ? word.en + ' auswählen oder abwählen' : word.en + ' bearbeiten');
      const badge = element('span', isDifficult(word) ? 'Nochmal üben' : word.practice?.stage>=2 ? 'Nach Abstand bestätigt' : word.practice?.stage ? 'Aus dem Kopf' : word.seen ? 'Schon geübt' : 'Neu',
        'word-state' + (isDifficult(word) ? ' difficult' : word.recalled ? ' mastered' : ''));
      const more = element('button', '', 'icon-button word-more-button');
      more.append(uiIcon('more'));
      more.type = 'button';
      more.setAttribute('aria-label', 'Aktionen für ' + word.en);
      more.setAttribute('aria-haspopup', 'dialog');
      more.onclick = () => openWordActions(word, {
        info:() => openWordInfo(word.id), edit:() => editWord(word.id), remove:() => deleteWords([word.id])
      });
      if (selecting) {
        const label = element('label', '', 'word-select-check');
        const check = element('input');
        check.type = 'checkbox';
        check.setAttribute('aria-label', word.en + ' – ' + word.de);
        check.checked = selected.has(word.id);
        row.classList.toggle('selected', check.checked);
        check.onchange = () => {
          if (check.checked) selected.add(word.id);
          else selected.delete(word.id);
          row.classList.toggle('selected', check.checked);
          updateSelection();
        };
        edit.onclick = () => check.click();
        label.append(check);
        row.append(label);
      } else edit.onclick = () => editWord(word.id);
      const actions=element('div','','word-row-actions');
      if(!selecting)actions.append(audioAction(speak,word.en.replace(/\s+[–—]\s+/g,'. '),word.language||'en',
       {name:word.en+' anhören',compact:true}));
      actions.append(more);
      row.append(edit, element('span', word.de, 'word-translation'), badge, actions);
      list.append(row);
    }
    show('morewords',words.length > wordLimit);
    if ($('importhistorydialog').open) renderHistory();
  }

  function reset() {
    selected.clear();
    selecting = false;
    wordLimit = WORDS_PER_PAGE;
    $('wordtest').value = '';
    $('wordimport').value = '';
    $('wordduplicates').checked = false;
    $('wordbatchdialog').close();
    $('importhistorydialog').close();
  }

  function finish(message, undo) {
    selected.clear();
    selecting = false;
    persist();
    render();
    toast(message, undo);
  }

  async function deleteWords(ids) {
    const db = getDB();
    const set = new Set(ids);
    if (openSessions(db).some(session => session.items.some(item => set.has(item.id)))) {
      toast('Ein Wort in der Auswahl gehört zur offenen Runde. Beende die Runde oder wähle es ab.');
      return;
    }
    const tests = db.tests.filter(test => test.wordIds.some(id => set.has(id))).length;
    if (!await decision(count(ids.length) + ' löschen?', 'Damit verschwindet die Auswahl aus der Sammlung' +
      (tests ? ' und aus ' + tests + (tests === 1 ? ' Test' : ' Tests') : '') + '.',
      'Wörter löschen', 'Abbrechen') || db !== getDB()) return;
    const removed = removeCollectionWords(db, ids);
    if (!removed) return;
    finish(count(removed.count) + ' gelöscht.', () => {
      if (db !== getDB()) return;
      removed.restore();
      persist();
      render();
    });
  }

  function renderHistory() {
    const db = getDB();
    const list = $('importhistorylist');
    list.replaceChildren();
    const rows = currentImports();
    const wordIds = new Set(getWords().map(word => word.id));
    if (!rows.length) list.append(element('p', 'Hier erscheinen deine nächsten Datei-, Foto- und Textimporte.', 'empty-state'));
    for (const entry of rows) {
      const row = element('article', '', 'import-history-row');
      const test = db.tests.find(test => test.id === entry.testId);
      const date = new Date(entry.date).toLocaleString('de-DE', {dateStyle:'short', timeStyle:'short'});
      row.append(element('strong', entry.name), element('p', [
        {photo:'Foto', file:'Datei', text:'Text', book:'Buchseite'}[entry.source], date,
        count(entry.wordIds.filter(id => wordIds.has(id)).length), test?.name
      ].filter(Boolean).join(' · '), 'hint'));
      const actions = element('div', '', 'import-history-actions');
      actions.append(button('Wörter anzeigen', 'list', () => {
        $('importhistorydialog').close();
        reset();
        for (const id of ['wordsearch','filter','wordtopic']) $(id).value = '';
        navigate('words');
        $('wordimport').value = entry.id;
        $('wordfiltersummary').closest('details').open = true;
        renderWords();
      }), button('Import rückgängig', 'undo', async () => {
        $('importhistorydialog').close();
        if (!await decision('Import rückgängig machen?', 'Die App entfernt die neu angelegten, unbenutzten Wörter und die Testzuordnungen dieses Imports. Gelernte oder bearbeitete Wörter und Wörter aus anderen Listen bleiben erhalten.',
          'Import rückgängig machen', 'Abbrechen') || db !== getDB()) return;
        const result = undoWordImport(db, entry.id);
        if (result) finish(count(result.deleted) + ' entfernt · ' + result.unlinked + ' Testzuordnungen gelöst.' +
          (result.kept ? ' ' + count(result.kept) + ' behalten.' : ''));
      }));
      row.append(actions);
      const cards=importCardProgress(entry);
      if(cards?.missing.length){
        const status=element('p',cards.ready+' von '+cards.total+' Lernkarten fertig.','hint');
        status.setAttribute('role','status');
        const prepare=button('Lernkarten ergänzen','book',()=>{
          prepareImportCards(entry,progress=>{
            status.textContent=progress.ready+' von '+progress.total+' Lernkarten bereit.'+(progress.message?' '+progress.message:'');
            prepare.disabled=progress.busy||!progress.missing.length;
          });
        });
        actions.append(prepare);
        row.append(status);
      }
      list.append(row);
    }
  }

  function openHistory() {
    renderHistory();
    $('importhistorydialog').showModal();
  }

  function batchFields() {
    const action = $('wordbatchaction').value;
    const text = action === 'topic' || action === 'lesson';
    const test = action === 'addtest' || action === 'removetest';
    show('wordbatchtextwrap', text);
    show('wordbatchtestwrap', test);
    $('wordbatchtext').required = text;
    $('wordbatchtext').setAttribute('list', action === 'topic' ? 'topiclist' : 'lessonlist');
    $('wordbatchlabel').textContent = action === 'topic' ? 'Neues Thema' : 'Neue Lektion';
    $('wordbatchdetail').textContent = {
      merge:'Die meistgeübte Karte einer Gruppe bleibt erhalten. Testzuordnungen und Lernstände werden zusammengeführt.',
      removetest:'Die Wörter bleiben in der Sammlung.',
      delete:'Die Wörter werden auch aus den gespeicherten Tests entfernt.'
    }[action] || '';
    $('wordbatchsubmit').disabled = test && !getTests().length;
  }

  $('wordselect').onclick = () => {
    selecting = !selecting;
    if (!selecting) selected.clear();
    renderWords();
  };
  $('selectvisiblewords').onclick = () => {
    const words = visibleWords();
    const all = words.every(word => selected.has(word.id));
    for (const {id} of words) {
      if (all) selected.delete(id);
      else selected.add(id);
    }
    renderWords();
  };
  function filterWords() {
    wordLimit = WORDS_PER_PAGE;
    renderWords();
  }
  $('morewords').onclick = () => {
    const firstNewRow = wordLimit;
    wordLimit += WORDS_PER_PAGE;
    renderWords();
    $('wordlist').children[firstNewRow]?.querySelector('.word-edit').focus();
  };
  for (const id of ['filter','wordtopic','wordtest','wordimport','wordduplicates']) $(id).onchange = filterWords;
  $('wordsearch').oninput = filterWords;
  $('importhistory').onclick = openHistory;
  $('importhistoryfromadd').onclick = openHistory;
  function openPrint(){
    if(selected.size){
      printWords(getWords().filter(word => selected.has(word.id)), 'Ausgewählte Vokabeln');
      return;
    }
    const test = getTests().find(row => row.id === $('wordtest').value);
    const title = [test?.name, $('filter').value, $('wordtopic').value].filter(Boolean).join(' · ');
    printWords(visibleWords(), title || 'Mein Wortschatz');
  }
  $('wordprint').onclick = $('wordbatchprint').onclick = openPrint;
  $('applywordbatch').onclick = () => {
    $('wordbatchsummary').textContent = count(selected.size) + ' ausgewählt.';
    $('wordbatchaction').value = $('wordduplicates').checked ? 'merge' : $('wordtest').value ? 'removetest' : 'topic';
    $('wordbatchtext').value = '';
    const tests = getTests();
    $('wordbatchtest').replaceChildren(...tests.map(test => new Option(test.name, test.id)));
    $('wordbatchtest').value = $('wordtest').value || tests[0]?.id || '';
    batchFields();
    $('wordbatchdialog').showModal();
  };
  $('wordbatchaction').onchange = batchFields;
  $('wordbatchform').onsubmit = async event => {
    event.preventDefault();
    const db = getDB();
    const ids = [...selected], set = new Set(ids);
    const action = $('wordbatchaction').value;
    const value = $('wordbatchtext').value.trim();
    const test = db.tests.find(test => test.id === $('wordbatchtest').value);
    if ((action === 'topic' || action === 'lesson') && !value) return $('wordbatchtext').focus();
    $('wordbatchdialog').close();
    if (action === 'delete') return deleteWords(ids);
    if (action === 'merge') {
      const groups = duplicateGroups(db.words.filter(word => set.has(word.id)));
      if (!groups.length) return toast('Wähle mindestens zwei identische Wortpaare aus.');
      if (!await decision('Dubletten zusammenführen?', 'Für jede identische Gruppe bleibt die meistgeübte Karte mit den zusammengeführten Lernständen und Testzuordnungen übrig.',
        'Zusammenführen', 'Abbrechen') || db !== getDB()) return;
      const result = mergeWordDuplicates(db, ids);
      return finish(count(result.merged) + ' zusammengeführt.' + (result.skipped ? ' Wörter aus der offenen Runde bleiben separat.' : ''));
    }
    if (action === 'addtest' && test) {
      const before = test.wordIds.length;
      test.wordIds = [...new Set([...test.wordIds, ...ids])];
      retainTest(db, test.id);
      return finish(count(test.wordIds.length - before) + ' zum Test „' + test.name + '“ hinzugefügt.');
    }
    if (action === 'removetest' && test) {
      const affected=test.wordIds.filter(id=>set.has(id)).length;
      if(!affected)return toast('Die Auswahl enthält keine Wörter aus diesem Test.');
      if(!await decision(count(affected)+' aus „'+test.name+'“ entfernen?',
        'Die Vokabeln bleiben in deinem Wortschatz.','Aus dem Test entfernen','Abbrechen')||db!==getDB())return;
      const removed = removeTestWords(db, test, ids);
      return finish(count(removed) + ' aus „' + test.name + '“ entfernt.');
    }
    const field = action === 'lesson' ? 'lesson' : 'topic';
    const changes = db.words.filter(word => set.has(word.id) && word[field] !== (action === 'cleartopic' ? '' : value));
    for (const word of changes) word[field] = action === 'cleartopic' ? '' : value;
    retainWords(db, changes.map(word => word.id));
    finish(count(changes.length) + ' aktualisiert.');
  };
  return {render:renderWords, reset, visibleWords};
}
