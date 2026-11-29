import test from 'node:test';
import assert from 'node:assert/strict';
import {migrateDatabase, newDatabase, newWord} from '../public/learning-core.js';
import {matchIndex, mergeWordDuplicates, removeCollectionWords, removeTestWords, retainWords, saveWordImport, undoWordImport} from '../public/word-management.js';
import {tablePairs} from '../public/import-files.js';

const empty = () => ({...newDatabase(), words:[]});
const importPairs = (db, pairs, options = {}) => saveWordImport(db, pairs, {
  name:'Arbeitsblatt', source:'file', lesson:'Unit 4', topic:'', ...options
});

test('an import reuses exact pairs across lessons and keeps meanings and languages separate', () => {
  const db = empty();
  const learned = {...newWord('colour', 'Farbe', 'Unit 1'), seen:3, level:2};
  db.words.push(learned, newWord('colour', 'Farbe', 'French', 'fr'));
  const matches = matchIndex(db.words, 'en');
  assert.equal(matches.find('color', 'Farbe').type, 'similar');
  assert.equal(matches.find('colour', 'einfärben').type, 'similar');
  const result = importPairs(db, [['COLOUR','Farbe'],['colour','Farbe'],['colour','einfärben','Kunst']], {newTest:{name:'Friday',date:''}});
  assert.equal(result.added, 1);
  assert.equal(result.duplicates, 2);
  assert.equal(result.test.wordIds.length, 2);
  assert.equal(result.test.wordIds[0], learned.id);
  assert.equal(db.words.find(word => word.id === result.test.wordIds[1]).topic, 'Kunst');
  assert.equal(learned.lesson, 'Unit 1');
  assert.equal(learned.seen, 3);
});

test('an older import can be reversed after syncing without removing existing or learned words', () => {
  let db = empty();
  const existing = newWord('pen','Stift','Unit 3');
  db.words.push(existing);
  const first = importPairs(db, [['pen','Stift'], ['chalk','Kreide'], ['ruler','Lineal'], ['glue','Kleber']],
    {newTest:{name:'School',date:''}});
  const second = importPairs(db, [['chalk','Kreide'], ['desk','Tisch']], {test:first.test});
  db.words.find(word => word.en === 'ruler').seen = 1;
  db = migrateDatabase(JSON.parse(JSON.stringify(db)));
  assert.deepEqual(undoWordImport(db, first.entry.id), {deleted:1, kept:2, unlinked:3});
  assert.deepEqual(db.words.map(word => word.en), ['pen','chalk','ruler','desk']);
  assert.equal(db.tests[0].wordIds.length, 2);
  assert.deepEqual(undoWordImport(db, second.entry.id), {deleted:2, kept:0, unlinked:2});
  assert.deepEqual(db.words.map(word => word.id)[0], existing.id);
  assert.equal(db.words.length, 2);
  assert.equal(db.tests.length, 0);
});

test('manual edits, open rounds and other tests retain words on import reversal', () => {
  const db = empty();
  const result = importPairs(db, [['fox','Fuchs'],['owl','Eule'],['dog','Hund'],['cat','Katze']]);
  const [fox, owl, dog] = result.entry.createdIds;
  retainWords(db, [fox]);
  db.session = {items:[{id:owl}]};
  db.tests.push({id:'animals', wordIds:[dog]});
  assert.equal(undoWordImport(db, result.entry.id).deleted, 1);
  assert.deepEqual(db.words.map(word => word.id), [fox, owl, dog]);
});

test('bulk test removal preserves collection words; bulk deletion undo restores provenance and tests', () => {
  const db = empty();
  const result = importPairs(db, [['chat','chatten'],['duck','Ente']], {newTest:{name:'Set',date:''}});
  const [chat, duck] = result.test.wordIds;
  assert.equal(removeTestWords(db, result.test, [chat]), 1);
  assert.equal(db.words.length, 2);
  assert.deepEqual(result.entry.linkedIds, [duck]);
  db.session = {items:[{id:duck}]};
  assert.equal(removeCollectionWords(db,[duck]), null);
  db.session = null;
  const removal = removeCollectionWords(db,[duck]);
  assert.equal(removal.count, 1);
  assert.deepEqual(result.entry.wordIds, [chat]);
  assert.equal(result.test.wordIds.length, 0);
  removal.restore();
  assert.deepEqual(result.entry.wordIds, [chat,duck]);
  assert.deepEqual(result.test.wordIds, [duck]);
  assert.equal(db.words.length, 2);
});

test('merging identical cards preserves progress, alternatives, and the tests that used both copies', () => {
  const db = empty();
  const first = importPairs(db, [['plane','Flugzeug']], {newTest:{name:'Journey',date:''}});
  const a = db.words[0], b = newWord('Plane','Flugzeug','Unit 1');
  a.seen = 2;
  a.aliases.en.push('aeroplane');
  b.seen = 4;
  b.level = 4;
  b.aliases.en.push('airplane');
  db.words.push(b, newWord('plane','Ebene'));
  db.tests.push({id:'second', wordIds:[b.id,a.id]});
  assert.deepEqual(mergeWordDuplicates(db,[a.id,b.id]),{merged:1,skipped:0});
  assert.equal(db.words.length, 2);
  assert.equal(b.seen, 6);
  assert.equal(b.level,4);
  assert.deepEqual(b.aliases.en,['airplane','aeroplane']);
  assert.deepEqual(db.tests.map(t=>t.wordIds),[[b.id],[b.id]]);
  undoWordImport(db, first.entry.id);
  assert.equal(db.words[0].id, b.id);
  assert.deepEqual(db.tests[0].wordIds,[b.id]);
});

test('local CSV understands quoted punctuation, German-first headers, and TSV verb forms', () => {
  assert.deepEqual(tablePairs('\uFEFFDeutsch;English\r\n"Birne; Obst";pear\r\nTag;"say ""hi"""','csv'), [
    ['pear','Birne; Obst'],['say "hi"','Tag']
  ]);
  assert.deepEqual(tablePairs('Grundform\tSimple Past\tPast Participle\tDeutsch\nride\trode\tridden\treiten','tsv'),[
    ['ride – rode – ridden','reiten']
  ]);
  assert.deepEqual(tablePairs('English,German\nword,','csv'),[]);
});
