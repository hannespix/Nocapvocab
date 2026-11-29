import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument, StandardFonts} from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {pdfImportParts, pdfSections, textSections} from '../public/bulk-import.js';
import {newDatabase, migrateDatabase} from '../public/learning-core.js';
import {handwritingSuggestions,saveWordImport,undoWordImport} from '../public/word-management.js';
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

test('744 PDF word pairs preserve both columns and source order without an AI section', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const expected = Array.from({length:744},(_,i) => ['English term '+i,'Deutsches Wort '+i]);
  const draw = (page,text,x,y) => page.drawText(text,{font,size:11,x,y});
  for (let start=0;start<expected.length;start+=31) {
    const page = doc.addPage([600,800]);
    if (!start) {
      draw(page,'Deutsch',50,754);
      draw(page,'Englisch',330,754);
    }
    for (const [row,[en,de]] of expected.slice(start,start+31).entries()) {
      draw(page,de,50,730-row*20);
      draw(page,en,330,730-row*20);
    }
    draw(page,'Seite '+(start/31+1),270,24);
  }
  const file = new Blob([await doc.save()]);
  const parts = await pdfImportParts(file,{pdfjs,language:'en',
    loadPdfLib:() => assert.fail('A labelled digital table should not need PDF vision.')});
  assert.deepEqual(parts.flatMap(part => part.pairs),expected);
  assert.ok(parts.every(part => !part.text && !part.read));
});

test('unclear PDF text and illustrated pages remain in the analysis path', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const ordinary = doc.addPage([600,800]);
  const illustrated = doc.addPage([610,800]);
  for (const page of [ordinary,illustrated]) {
    page.drawText('A chapter with some readable text',{font,size:12,x:40,y:710});
    page.drawText('The second line should also be preserved.',{font,size:12,x:40,y:685});
  }
  const image = await doc.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+pUuoAAAAASUVORK5CYII=');
  illustrated.drawImage(image,{x:40,y:360,width:420,height:245});
  const parts = await pdfImportParts(new Blob([await doc.save()]),{pdfjs,language:'en',loadPdfLib:() => PDFDocument});
  assert.match(parts[0].text,/second line should also be preserved/);
  assert.equal(parts[1].label,'Seite 2');
  const original = await PDFDocument.load(await (await parts[1].read()).arrayBuffer());
  assert.equal(original.getPageCount(),1);
  assert.equal(original.getPage(0).getWidth(),610);
});

test('PDF imports retain spaced phrases and the three forms of an irregular verb', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([600,800]);
  const draw = (text,x,y) => page.drawText(text,{font,size:11,x,y});
  for (const [i,header] of ['Base form','Simple past','Past participle','Deutsch'].entries()) draw(header,45+i*135,740);
  draw('go',45,716);
  draw('went',180,716);
  draw('gone',315,716);
  draw('zu Fuß ',450,716);
  draw('gehen',450+font.widthOfTextAtSize('zu Fuß ',11),716);
  const parts = await pdfImportParts(new Blob([await doc.save()]),{pdfjs,language:'en',
    loadPdfLib:() => assert.fail('A labelled verb table should not need PDF vision.')});
  assert.deepEqual(parts.flatMap(({pairs}) => pairs),[['go – went – gone','zu Fuß gehen']]);
});

test('handwriting corrections require an uncertain row and one matching counterpart', () => {
  const words = [
    {en:'journey',de:'Reise',language:'en'},
    {en:'colour',de:'Farbe',language:'en'},
    {en:'dine',de:'essen',language:'en'},
    {en:'dine',de:'speisen',language:'en'},
    {en:'bite',de:'essen',language:'en'},
    {en:'école',de:'Schule',language:'fr'}
  ];
  const pairs = [
    {en:'joumey',de:'Reise',uncertain:true,note:'Buchstaben schwer zu lesen.'},
    {en:'color',de:'Farbe',uncertain:false},
    {en:'dite',de:'essen',uncertain:true},
    {en:'joumey',de:'',uncertain:true},
    {en:'ecole',de:'Schule',uncertain:true}
  ];
  const review = handwritingSuggestions(pairs,words,'en');
  assert.equal(review[0].en,'journey');
  assert.equal(review[0].uncertain,true);
  assert.match(review[0].note,/joumey.*journey/);
  assert.deepEqual(review.slice(1),pairs.slice(1));
  assert.equal(handwritingSuggestions([pairs[4]],words,'fr')[0].en,'école');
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
