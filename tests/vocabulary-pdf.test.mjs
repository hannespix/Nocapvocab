import test from 'node:test';
import assert from 'node:assert/strict';
import * as pdfLib from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {cleanEducation} from '../public/learning-core.js';
import {buildVocabularyPdf} from '../public/vocabulary-pdf.js';

const words=[
 {language:'fr',en:'revenir',de:'zurückkommen',education:cleanEducation({
  version:3,explanationLanguage:'fr',explanationLocale:'fr-FR',partOfSpeech:'verbe',verbType:'irregular',
  explanation:'Aller de nouveau à un endroit.',example:'Elle revient à l’école.',exampleDe:'Sie kommt zur Schule zurück.',
  wordOrigin:'Le préfixe re- exprime la répétition.',forms:[{label:'je',text:'reviens'},{label:'nous',text:'revenons'}]
 })},
 {language:'fr',en:'cœur',de:'Herz'}
];
const source={title:'Unité 4 · Französisch',language:'fr',words};
const extras={examples:true,explanations:true,origin:true,grammar:true};

async function readPage(pdf, number) {
 const page=await pdf.getPage(number),text=await page.getTextContent();
 return text.items.filter(item=>item.str.trim());
}

test('a vocabulary list includes only the selected extras and keeps French characters',async()=>{
 const plain=await pdfjs.getDocument({data:await buildVocabularyPdf(source,pdfLib),useSystemFonts:true}).promise;
 const plainText=(await readPage(plain,1)).map(item=>item.str).join(' ');
 assert.match(plainText,/Französisch.*Deutsch.*revenir.*zurückkommen.*cœur.*Herz/);
 assert.doesNotMatch(plainText,/Elle revient|Wortherleitung|Konjugation/);
 await plain.destroy();
 const enriched=await pdfjs.getDocument({data:await buildVocabularyPdf({...source,details:extras},pdfLib),useSystemFonts:true}).promise;
 const all=(await readPage(enriched,1)).map(item=>item.str).join(' ');
 assert.match(all,/Elle revient à l’école.*Sie kommt zur Schule zurück/);
 assert.match(all,/Wortherleitung.*Le préfixe re- exprime la répétition/);
 assert.match(all,/Konjugation.*je reviens.*nous revenons/);
 await enriched.destroy();
});

test('card backs mirror columns and keep rows aligned even on a partially filled second sheet',async()=>{
 const additional=Array.from({length:5},(_,i)=>({language:'fr',en:'mot '+i,de:'Wort '+i}));
 const pdf=await pdfjs.getDocument({data:await buildVocabularyPdf({...source,words:[...words,...additional],format:'cards',front:'de',details:extras},pdfLib),useSystemFonts:true}).promise;
 assert.equal(pdf.numPages,4);
 const front=await readPage(pdf,1),back=await readPage(pdf,2);
 const placement=(items,term)=>items.find(item=>item.str.trim()===term)?.transform;
 assert.ok(placement(front,'zurückkommen')[4]<placement(front,'Herz')[4]);
 assert.ok(placement(back,'revenir')[4]>placement(back,'cœur')[4]);
 assert.equal(placement(back,'revenir')[5],placement(back,'cœur')[5]);
 assert.doesNotMatch(front.map(item=>item.str).join(' '),/Erklärung|Elle revient/);
 assert.match(back.map(item=>item.str).join(' '),/Aller de nouveau à un endroit/);
 const lastFront=await readPage(pdf,3),lastBack=await readPage(pdf,4);
 assert.ok(placement(lastFront,'Wort 4')[4]<placement(lastBack,'mot 4')[4]);
 await pdf.destroy();
});
