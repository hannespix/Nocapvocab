import {newWord,normalize,clearWordRecall,assessmentProfile,verbForms} from './learning-core.js';
export function snapshotTest(db,testId){
 const test=db.tests.find(t=>t.id===testId);if(!test)throw Error('Test nicht gefunden.');
 const words=new Map(db.words.map(word=>[word.id,word]));
 const profile=assessmentProfile(test.profile);
 const items=test.wordIds.map(id=>words.get(id)).filter(Boolean).map(w=>({id:w.id,en:profile.activity==='forms'&&verbForms(w).length===3?verbForms(w).join(' – '):w.en,originalEn:w.en,de:w.de,topic:w.topic||'',context:w.context||'',aliases:w.aliases}));
 return {testId:test.id,title:test.name,date:test.date,profile,language:test.language||'en',items};
}
export function splitTestShareItems(items){
 const encoder=new TextEncoder(), groups=[];
 let chunk=[],size=0;
 for(const item of items){
  const bytes=encoder.encode(JSON.stringify(item)).length+1;
  if(chunk.length&&size+bytes>300_000){groups.push(chunk);chunk=[];size=0;}
  chunk.push(item);size+=bytes;
 }
 if(chunk.length)groups.push(chunk);
 return groups;
}
export function importSharedTest(db,share){
 const existing=db.tests.find(t=>t.sourceShareId===share.id);if(existing)return existing;
 if(db.tests.length>=100||db.words.length+share.items.length>10000)throw Error('Deine Sammlung ist voll. Bitte erst Platz schaffen.');
 // Each copy owns its words: editing a friend's test cannot change other tests.
 const words=share.items.map(item=>({...newWord(item.en,item.de,share.title,share.language),topic:item.topic||'',...(item.context?{context:item.context}:{}),aliases:structuredClone(item.aliases||{en:[],de:[]})}));
 const test={id:crypto.randomUUID(),language:share.language,name:share.title,date:share.date||'',profile:assessmentProfile(share.profile),proof:{},wordIds:words.map(w=>w.id),sourceShareId:share.id};
 db.words.push(...words);db.tests.push(test);return test;
}
export function applyTestSuggestion(db,share,suggestion){
 const test=db.tests.find(t=>t.id===share.testId);if(!test||test.language!==share.language)throw Error('Der ursprüngliche Test ist nicht mehr vorhanden.');
 if(db.session)throw Error('Bitte zuerst die laufende Lernrunde abschließen.');
 const payload=suggestion.payload;
 if(payload.kind==='message')return;
 if(payload.kind==='add'){
  const duplicate=test.wordIds.map(id=>db.words.find(w=>w.id===id)).find(w=>w&&normalize(w.en)===normalize(payload.en)&&normalize(w.de)===normalize(payload.de));
  if(duplicate)return;
  if(db.words.length>=10000)throw Error('Deine Sammlung ist voll.');
  const word=newWord(payload.en,payload.de,test.name,test.language);db.words.push(word);test.wordIds.push(word.id);return;
 }
 const original=share.items.find(w=>w.id===payload.itemId),word=db.words.find(w=>w.id===payload.itemId);
 if(!original||!word||!test.wordIds.includes(word.id))throw Error('Das betroffene Wort wurde inzwischen entfernt.');
 if(word.en!==(original.originalEn||original.en)||word.de!==original.de)throw Error('Dieses Wort wurde inzwischen geändert. Bitte den Vorschlag manuell prüfen.');
 // Keep corrections scoped to this test if another test shares the word.
 let target=word;if(db.tests.some(t=>t.id!==test.id&&t.wordIds.includes(word.id))){target={...structuredClone(word),id:crypto.randomUUID()};db.words.push(target);test.wordIds=test.wordIds.map(id=>id===word.id?target.id:id);if(test.recalledWordIds)test.recalledWordIds=test.recalledWordIds.filter(id=>id!==word.id);if(test.proof)delete test.proof[word.id];}
 clearWordRecall(db,target);
 Object.assign(target,{en:payload.en,de:payload.de,education:null,aliases:{en:[],de:[]},level:0,due:0});
}
