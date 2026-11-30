import {newWord, normalize, primaryEnglish, judgeAnswer, openSessions} from './learning-core.js';

export const pairKey = (en, de) => JSON.stringify([normalize(en), normalize(de)]);
const keyOf = word => pairKey(word.en, word.de);
const importRelations = ['wordIds', 'createdIds', 'linkedIds'];
const languageOf = word => word.language || 'en';
const unique = values => [...new Set(values)];

export function matchIndex(words, language) {
  const exact = new Map();
  const terms = new Map();
  const meanings = new Map();
  for (const word of words) {
    if (languageOf(word) !== language) continue;
    const key = keyOf(word);
    const last = exact.get(key);
    if (!last || last.seen < word.seen) exact.set(key, word);
    const term = normalize(primaryEnglish(word.en)).replace(/^to /, '');
    if (!terms.has(term)) terms.set(term, word);
    const meaning = normalize(word.de);
    if (!meanings.has(meaning)) meanings.set(meaning, []);
    meanings.get(meaning).push(word);
  }
  return {
    find(en, de) {
      const match = exact.get(pairKey(en, de));
      if (match) return {type:'exact', word:match};
      const term = primaryEnglish(en).replace(/^to /i, '');
      const similar = terms.get(normalize(term)) || (
        language === 'en' && meanings.get(normalize(de))?.find(
          word => judgeAnswer(term, primaryEnglish(word.en), language).variant
        )
      );
      return similar ? {type:'similar', word:similar} : {type:'new'};
    }
  };
}

function nearHandwriting(read, saved) {
  if (read === saved || Math.min(read.length,saved.length) < 4 || Math.abs(read.length-saved.length) > 1) return false;
  const plain = value => value.normalize('NFD').replace(/\p{M}/gu,'');
  if (plain(read) === plain(saved)) return true;
  for (const [letters,glyph] of [['rn','m'],['vv','w'],['cl','d']]) {
    if (read.replace(letters,glyph) === saved || saved.replace(letters,glyph) === read) return true;
  }
  let start = 0;
  while (read[start] === saved[start]) start++;
  const a = read.slice(start), b = saved.slice(start);
  if (read.length === saved.length) {
    return a.slice(1) === b.slice(1) ||
      a.length >= 2 && a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2);
  }
  return a.length > b.length ? a.slice(1) === b : a === b.slice(1);
}

export function handwritingSuggestions(pairs, words, language) {
  const byEn = new Map(), byDe = new Map();
  for (const word of words) {
    if (languageOf(word) !== language) continue;
    for (const [index,side] of [[byEn,'en'],[byDe,'de']]) {
      const text = normalize(word[side]);
      if (!index.has(text)) index.set(text,[]);
      index.get(text).push(word);
    }
  }
  return pairs.map(pair => {
    if (!pair.uncertain || !pair.en || !pair.de) return pair;
    const en = normalize(pair.en), de = normalize(pair.de);
    const sameMeaning = byDe.get(de) || [];
    if (sameMeaning.some(word => normalize(word.en) === en)) return pair;
    const candidates = new Map();
    for (const [matches,side,before] of [[sameMeaning,'en',en],[byEn.get(en) || [],'de',de]]) {
      for (const word of matches) {
        if (nearHandwriting(before,normalize(word[side]))) candidates.set(pairKey(word.en,word.de),{word,side});
      }
    }
    if (candidates.size !== 1) return pair;
    const {word,side} = candidates.values().next().value;
    return {...pair,[side]:word[side],
      note:'Vorschlag aus deinem Wortschatz: „'+pair[side]+'“ → „'+word[side]+'“. ' + (pair.note || '')};
  });
}

export function duplicateGroups(words) {
  const groups = new Map();
  for (const word of words) {
    const key = languageOf(word) + keyOf(word);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(word);
  }
  return [...groups.values()].filter(group => group.length > 1);
}

export function saveWordImport(db, pairs, {name, source, lesson, topic, test, newTest}) {
  const language = db.settings.language;
  const matches = matchIndex(db.words, language);
  const ids = new Set();
  const createdIds = new Set();
  const withinImport = new Map();
  let duplicates = 0;
  for (const [en, de, suggestedTopic, context] of pairs) {
    const key = pairKey(en, de);
    const match = matches.find(en, de);
    let word = withinImport.get(key) || (match.type === 'exact' ? match.word : null);
    if (word) {
      duplicates++;
    } else {
      word = newWord(en, de, lesson, language);
      word.topic = topic || suggestedTopic || '';
      if (context) word.context = context;
      db.words.push(word);
      createdIds.add(word.id);
    }
    withinImport.set(key, word);
    ids.add(word.id);
  }
  if (newTest) {
    test = {...newTest, id:crypto.randomUUID(), language, wordIds:[]};
    db.tests.push(test);
  }
  const linkedIds = test ? [...ids].filter(id => !test.wordIds.includes(id)) : [];
  if (test) test.wordIds.push(...linkedIds);
  const entry = {
    id:crypto.randomUUID(), language, name, source, date:Date.now(), wordIds:[...ids],
    createdIds:[...createdIds], linkedIds, testId:test?.id || '', createdTest:!!newTest
  };
  if (ids.size) db.imports.unshift(entry);
  return {entry, test, duplicates, added:createdIds.size};
}

export function retainWords(db, ids) {
  const set = new Set(ids);
  for (const entry of db.imports) entry.createdIds = entry.createdIds.filter(id => !set.has(id));
}

export function retainTest(db, testId) {
  for (const entry of db.imports) if (entry.testId === testId) entry.createdTest = false;
}

export function removeTestWords(db, test, ids) {
  const set = new Set(ids);
  const removed = test.wordIds.filter(id => set.has(id));
  test.wordIds = test.wordIds.filter(id => !set.has(id));
  if (test.recalledWordIds) test.recalledWordIds = test.recalledWordIds.filter(id => !set.has(id));
  if(test.proof)for(const id of removed)delete test.proof[id];
  for (const entry of db.imports) if (entry.testId === test.id) {
    entry.linkedIds = entry.linkedIds.filter(id => !set.has(id));
  }
  retainTest(db, test.id);
  return removed.length;
}

export function removeCollectionWords(db, ids) {
  const set = new Set(ids);
  if (openSessions(db).some(session => session.items.some(item => set.has(item.id)))) return null;
  const deleted = db.words.map((word, index) => ({word, index})).filter(({word}) => set.has(word.id));
  const tests = db.tests.map(test => ({id:test.id, ids:test.wordIds.filter(id => set.has(id)),
    recalled:(test.recalledWordIds || []).filter(id => set.has(id)),proof:Object.entries(test.proof||{}).filter(([id])=>set.has(id))})).filter(t => t.ids.length);
  const imports = db.imports.map(entry => ({
    id:entry.id,
    relations:importRelations.map(field => [field, entry[field].filter(id => set.has(id))])
  })).filter(entry => entry.relations.some(([, ids]) => ids.length));
  for (const {id} of imports) {
    const entry = db.imports.find(row => row.id === id);
    for (const field of importRelations) entry[field] = entry[field].filter(wordId => !set.has(wordId));
  }
  const recent = db.recentRound?.items.some(item => set.has(item.id)) ? db.recentRound : null;
  db.words = db.words.filter(word => !set.has(word.id));
  for (const {id} of tests) {
    const test = db.tests.find(t => t.id === id);
    test.wordIds = test.wordIds.filter(wordId => !set.has(wordId));
    if (test.recalledWordIds) test.recalledWordIds = test.recalledWordIds.filter(wordId => !set.has(wordId));
    if(test.proof)for(const wordId of set)delete test.proof[wordId];
  }
  if (recent) db.recentRound = null;
  return {count:deleted.length, restore() {
    const present = new Set(db.words.map(word => word.id));
    for (const {word, index} of deleted) if (!present.has(word.id)) db.words.splice(index, 0, word);
    for (const {id, ids, recalled,proof} of tests) {
      const test = db.tests.find(t => t.id === id);
      if (test) {
        test.wordIds = unique([...test.wordIds, ...ids]);
        if(proof.length)test.proof={...(test.proof||{}),...Object.fromEntries(proof)};
        if (recalled.length) test.recalledWordIds = unique([...(test.recalledWordIds || []),...recalled]);
      }
    }
    for (const {id, relations} of imports) {
      const entry = db.imports.find(row => row.id === id);
      if (entry) for (const [field, wordIds] of relations) entry[field] = unique([...entry[field], ...wordIds]);
    }
    if (recent && !db.recentRound) db.recentRound = recent;
  }};
}

export function undoWordImport(db, id) {
  const index = db.imports.findIndex(entry => entry.id === id);
  if (index < 0) return null;
  const [entry] = db.imports.splice(index, 1);
  const test = db.tests.find(t => t.id === entry.testId);
  const othersForTest = test ? db.imports.filter(row => row.testId === test.id) : [];
  let unlinked = 0;
  const sessions = openSessions(db);
  if (test) {
    const remove = new Set();
    for (const wordId of entry.linkedIds) {
      if (!test.wordIds.includes(wordId)) continue;
      const successor = othersForTest.find(row => row.wordIds.includes(wordId));
      if (successor) successor.linkedIds = unique([...successor.linkedIds, wordId]);
      else remove.add(wordId);
    }
    test.wordIds = test.wordIds.filter(wordId => !remove.has(wordId));
    if (test.recalledWordIds) test.recalledWordIds = test.recalledWordIds.filter(wordId => !remove.has(wordId));
    if(test.proof)for(const wordId of remove)delete test.proof[wordId];
    unlinked = remove.size;
    if (entry.createdTest) {
      if (othersForTest.length) othersForTest[0].createdTest = true;
      else if (!test.wordIds.length && !sessions.some(session => session.testId === test.id)) {
        db.tests = db.tests.filter(t => t !== test);
        if (db.settings.testId === test.id) db.settings.testId = '';
      }
    }
  }
  const used = new Set([...db.tests.flatMap(t => t.wordIds), ...sessions.flatMap(session => session.items.map(item => item.id))]);
  const deleted = new Set();
  let kept = 0;
  const words = new Map(db.words.map(word => [word.id, word]));
  for (const wordId of entry.createdIds) {
    const word = words.get(wordId);
    if (!word) continue;
    const successor = db.imports.find(row => row.wordIds.includes(wordId));
    if (successor) successor.createdIds = unique([...successor.createdIds, wordId]);
    if (word.seen || used.has(wordId) || successor) kept++;
    else deleted.add(wordId);
  }
  db.words = db.words.filter(word => !deleted.has(word.id));
  return {deleted:deleted.size, kept, unlinked};
}

export function mergeWordDuplicates(db, selectedIds) {
  const selected = new Set(selectedIds);
  const groups = duplicateGroups(db.words.filter(word => selected.has(word.id)));
  const active = new Set(openSessions(db).flatMap(session => session.items.map(item => item.id)));
  const replacements = new Map();
  let skipped = 0;
  for (const group of groups) {
    if (group.some(word => active.has(word.id))) {
      skipped += group.length;
      continue;
    }
    group.sort((a, b) => b.seen - a.seen || b.level - a.level || b.due - a.due);
    const [keep, ...rest] = group;
    for (const word of rest) {
      replacements.set(word.id, keep.id);
      keep.level = Math.max(keep.level, word.level);
      keep.due = keep.lastWrong || word.lastWrong ? 0 : Math.min(keep.due || Infinity, word.due || Infinity);
      if (!Number.isFinite(keep.due)) keep.due = 0;
      keep.lastWrong ||= word.lastWrong;
      keep.seen += word.seen;
      keep.mistakes += word.mistakes;
      if (word.recalled) keep.recalled = true;
      if(word.practice&&(!keep.practice||word.practice.at>keep.practice.at))keep.practice=word.practice;
      keep.travelDay = [keep.travelDay, word.travelDay].sort().at(-1);
      keep.topic ||= word.topic;
      keep.education ||= word.education;
      if (!keep.context && word.context) keep.context = word.context;
      for (const side of ['en', 'de']) {
        keep.aliases[side] = unique([...keep.aliases[side], ...word.aliases[side]]).slice(0, 20);
      }
    }
    retainWords(db, [keep.id]);
  }
  if (!replacements.size) return {merged:0, skipped};
  const remap = ids => unique(ids.map(id => replacements.get(id) || id));
  const keeperIds = new Set(replacements.values());
  for (const test of db.tests) {
    test.wordIds = remap(test.wordIds);
    if (test.recalledWordIds) test.recalledWordIds = remap(test.recalledWordIds);
    if(test.proof)for(const [oldId,newId] of replacements){
      const proof=test.proof[oldId];
      if(!proof)continue;
      if(!test.proof[newId]||proof.at>test.proof[newId].at)test.proof[newId]=proof;
      delete test.proof[oldId];
    }
    // A link after a merge may have multiple histories. Keep it until explicitly edited.
    if (test.wordIds.some(id => keeperIds.has(id))) {
      for (const entry of db.imports) if (entry.testId === test.id) {
        entry.linkedIds = entry.linkedIds.filter(id => !replacements.has(id) && !keeperIds.has(id));
      }
    }
  }
  for (const entry of db.imports) {
    entry.wordIds = remap(entry.wordIds);
    entry.createdIds = entry.createdIds.filter(id => !replacements.has(id));
  }
  db.words = db.words.filter(word => !replacements.has(word.id));
  if (db.recentRound?.items.some(item => replacements.has(item.id))) db.recentRound = null;
  return {merged:replacements.size, skipped};
}
