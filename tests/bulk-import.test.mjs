import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {pdfSections, textSections} from '../public/bulk-import.js';
import {newDatabase, migrateDatabase} from '../public/learning-core.js';
import {saveWordImport,undoWordImport} from '../public/word-management.js';
import {tablePairs} from '../public/import-files.js';

test('large PDFs are divided into sections covering every page in source order', async () => {
  const input = await PDFDocument.create();
  for(let i=0;i<25;i++) input.addPage([600+i,800]);
  const sections = await pdfSections(new Blob([await input.save()]),PDFDocument);
  assert.equal(sections.length,13);
  assert.equal(sections[0].label,'Seiten 1–2');
  assert.equal(sections.at(-1).label,'Seite 25');
  const widths=[];
  for(const section of sections){
    const copy=await PDFDocument.load(await (await section.read()).arrayBuffer());
    widths.push(...copy.getPages().map(page=>page.getWidth()));
  }
  assert.deepEqual(widths,Array.from({length:25},(_,i)=>600+i));
  const split=sections[0].split();
  assert.deepEqual(split.map(section=>section.label),['Seite 1','Seite 2']);
  assert.deepEqual(split[0].split(),[]);
});

test('1200 structured rows and long pasted text can be imported in one operation', () => {
  const list=Array.from({length:1200},(_,i)=>['Word '+i,'Wort '+i]);
  const lines=list.map(pair=>pair.join(';'));
  const text=lines.join('\n');
  assert.deepEqual(tablePairs('English;Deutsch\n'+text,'csv'),list);
  const parts=textSections(text);
  assert.ok(parts.length>10);
  assert.deepEqual(parts.flatMap(part=>part.text.split('\n')),lines);
  let db={...newDatabase(),words:[]};
  const saved=saveWordImport(db,list,{name:'1200 Wörter',source:'file',lesson:'Unit 1',topic:'',newTest:{name:'Vokabeltest',date:''}});
  assert.equal(saved.added,1200);
  assert.equal(saved.test.wordIds.length,1200);
  assert.equal(db.imports.length,1);
  const serialized=JSON.stringify(db);
  assert.ok(Buffer.byteLength(serialized)<1_200_000);
  db=migrateDatabase(JSON.parse(serialized));
  assert.deepEqual(undoWordImport(db,saved.entry.id),{deleted:1200,kept:0,unlinked:1200});
});

test('book-page vocabulary preserves its contextual example across account sync',()=>{
  const db={...newDatabase(),words:[]};
  saveWordImport(db,[['to shelter','Schutz suchen','Natur','We shelter under the bridge.']],
    {source:'book',name:'Buchseite',lesson:'Reading',topic:''});
  const recovered=migrateDatabase(JSON.parse(JSON.stringify(db)));
  assert.equal(recovered.words[0].context,'We shelter under the bridge.');
  assert.equal(recovered.words[0].topic,'Natur');
  assert.equal(recovered.imports[0].source,'book');
});
