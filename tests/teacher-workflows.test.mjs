import test from 'node:test';
import assert from 'node:assert/strict';
import {newDatabase,newWord,assessmentProfile,recordAnswer,journeyStatus,judgeAnswer,answerIssue,DAY,dailySelection,testProgress,advanceRecall,migrateDatabase} from '../public/learning-core.js';
import {selectSafeRows,importSelection} from '../public/photo-import.js';
import {matchIndex,saveWordImport,undoWordImport,retainWords,removeCollectionWords} from '../public/word-management.js';
import {mergeAccountState} from '../public/account-merge.js';

const now = Date.UTC(2026,10,30,15);
function createTest(words,profile=assessmentProfile(),id='test'){
 return {id,name:id,language:'en',wordIds:words.map(word=>word.id),profile,proof:{}};
}
const answer=(db,word,mode,from='de',id='test',correct=true,time=now)=>
 recordAnswer(db,word,correct,time,mode,id,{from,scoped:true,profile:db.tests.find(test=>test.id===id)?.profile});

test('only the required activity and direction advance their test journey',()=>{
 const db=newDatabase(),word=db.words[0];
 db.tests=[createTest([word]),createTest([word],{direction:'de',spelling:'strict',activity:'dictate'},'other')];
 answer(db,word,'choice');
 answer(db,word,'type','en');
 answer(db,word,'speak');
 assert.equal(journeyStatus(db,'en','test').distance,0);
 assert.equal(testProgress(db.tests[0],now).practiced,1);
 answer(db,word,'type');
 assert.equal(journeyStatus(db,'en','test').distance,1);
 assert.equal(journeyStatus(db,'en','other').distance,0);
 answer(db,word,'speak','de','other');
 assert.equal(journeyStatus(db,'en','other').distance,1);
 assert.equal(journeyStatus(migrateDatabase(db),'en','test').distance,1);
});

test('strict spelling honours case, articles, French accents and explicit UK/US variants',()=>{
 const strict={strict:true};
 assert.equal(judgeAnswer('apfel','Apfel','de',[],strict).correct,false);
 assert.equal(judgeAnswer('die Apfel','der Apfel','de',[],strict).correct,false);
 assert.equal(judgeAnswer('ecole','école','fr',[],strict).correct,false);
 assert.match(answerIssue('ecole','école','fr',[],strict),/Akzente/);
 assert.equal(judgeAnswer('color','colour','en',[],strict).correct,false);
 assert.match(answerIssue('color','colour','en',[],strict),/colour/);
 assert.equal(judgeAnswer('color','colour','en',['color'],strict).correct,true);
 assert.equal(judgeAnswer('color','colour','en').variant,true);
 const forms={forms:true,strict:true};
 assert.equal(judgeAnswer('go','go – went – gone','en',[],forms).correct,false);
 assert.equal(judgeAnswer('go, went, gone','go – went – gone','en',[],forms).correct,true);
});

test('strict dictation accepts recognition casing and terminal punctuation while enforcing the words',()=>{
 const dictated={strict:true,spoken:true},typed={strict:true};
 assert.deepEqual(judgeAnswer('Tour Eiffel.','tour Eiffel','fr',[],dictated),{correct:true,variant:true});
 assert.equal(judgeAnswer('Tour Eiffel','tour Eiffel','fr',[],typed).correct,false);
 assert.equal(judgeAnswer('LE COLLÈGE !','le collège','fr',[],dictated).correct,true);
 assert.equal(judgeAnswer('Tour Eifell','tour Eiffel','fr',[],dictated).correct,false);
 assert.equal(judgeAnswer('Ecole.','École','fr',[],dictated).correct,false);
 assert.match(answerIssue('Ecole.','École','fr',[],dictated),/Akzente/);
 assert.equal(judgeAnswer('Tour Eiffel','la tour Eiffel','fr',[],dictated).correct,false);
 assert.equal(judgeAnswer('L’École.','école','fr',["l'école"],dictated).correct,true);
 assert.equal(judgeAnswer('!','tour Eiffel','fr',[],dictated).correct,false);
});

test('flashcard self-assessment survives a reload without marking a test word as recalled',()=>{
 const db=newDatabase(),word=db.words[0];
 const test=createTest([word]);
 db.tests=[test];
 db.settings.mode='cards';
 db.session={mode:'cards',testId:test.id,language:'en',index:0,items:[{id:word.id,from:'de'}],results:[]};
 answer(db,word,'cards');
 db.session.results.push({id:word.id,correct:true,expected:word.en});
 const reloaded=migrateDatabase(db);
 assert.equal(reloaded.settings.mode,'cards');
 assert.equal(reloaded.session.mode,'cards');
 assert.equal(reloaded.session.results[0].correct,true);
 assert.equal(reloaded.words[0].recalled,undefined);
 assert.equal(reloaded.tests[0].proof[word.id].stage,0);
 assert.equal(journeyStatus(reloaded,'en',test.id).distance,0);
});

test('same-day repeats cannot unlock a longer gap; an error makes a previously recalled word due',()=>{
 const db=newDatabase(),word=db.words[0];
 db.tests=[createTest([word])];
 answer(db,word,'type');
 answer(db,word,'type','de','test',true,now+10_000);
 answer(db,word,'type','de','test',true,now+20_000);
 assert.equal(db.tests[0].proof[word.id].due,now+DAY);
 assert.equal(testProgress(db.tests[0],now).spaced,0);
 answer(db,word,'type','de','test',true,now+DAY);
 assert.equal(testProgress(db.tests[0],now+DAY).spaced,1);
 answer(db,word,'type','de','test',false,now+DAY+1);
 assert.equal(testProgress(db.tests[0],now+DAY+1).due,1);
 assert.equal(testProgress(db.tests[0],now+DAY+1).recalled,1);
});

test('short daily rounds mix due and new cards without collecting upcoming reviews',()=>{
 const db=newDatabase(),scope=createTest(db.words);
 for(const word of db.words.slice(0,8))scope.proof[word.id]=advanceRecall(undefined,true,now-DAY);
 for(const word of db.words.slice(8,10))scope.proof[word.id]=advanceRecall(undefined,true,now);
 const result=dailySelection(db.words,10,scope,now);
 assert.equal(result.repeat,6);
 assert.equal(result.fresh,4);
 assert.equal(result.words.includes(db.words[8]),false);
 assert.equal(new Set(result.words.map(word=>word.id)).size,10);
});

test('safe selection leaves all 30 uncertain OCR rows off; duplicate count matches saved words',()=>{
 const rows=Array.from({length:1000},(_,i)=>({
  en:'word '+i,de:'Wort '+i,checked:false,original:{uncertain:i>=970}
 }));
 selectSafeRows(rows);
 assert.equal(rows.filter(row=>row.checked).length,970);
 rows[1].en=rows[0].en;rows[1].de=rows[0].de;
 const existing=[newWord(rows[0].en,rows[0].de)];
 assert.deepEqual(importSelection(rows,matchIndex(existing,'en')),{added:968,reused:1,duplicates:1,total:969});
});

test('an edited imported word and a word used in a second test survive reversing its import',()=>{
 const db=newDatabase();
 const {entry}=saveWordImport(db,[['worksheet','Arbeitsblatt'],['pen','Stift'],['page','Seite']],
  {name:'Worksheet',source:'text',lesson:'Unit',newTest:{name:'Unit'}});
 const [edited,shared,unused]=entry.createdIds;
 retainWords(db,[edited]);
 db.tests.push({...createTest([]),id:'other',wordIds:[shared]});
 undoWordImport(db,entry.id);
 assert.ok(db.words.some(word=>word.id===edited));
 assert.ok(db.words.some(word=>word.id===shared));
 assert.ok(!db.words.some(word=>word.id===unused));
});

test('restoring removed words retains their per-test proof',()=>{
 const db=newDatabase(),word=db.words[0];
 db.tests=[createTest([word])];
 answer(db,word,'type');
 const undo=removeCollectionWords(db,[word.id]);
 assert.equal(testProgress(db.tests[0]).recalled,0);
 undo.restore();
 assert.equal(testProgress(db.tests[0]).recalled,1);
});

test('device merge retains offline practice and a test created on another device',async()=>{
 const initial=migrateDatabase(newDatabase()),device=structuredClone(initial),remote=structuredClone(initial),word=device.words[0];
 answer(device,word,'type','de','');
 remote.tests=[createTest([remote.words[0]])];
 const result=await mergeAccountState(initial,device,remote,()=>assert.fail('No conflict'));
 assert.equal(result.tests.length,1);
 assert.equal(result.words[0].practice.stage,1);
 assert.equal(result.total,1);
});

test('only fields changed on both sides ask for a choice and compatible edits still merge',async()=>{
 const initial=migrateDatabase(newDatabase()),device=structuredClone(initial),remote=structuredClone(initial);
 device.words[0].de='der Apfel';device.words[0].topic='Küche';
 remote.words[0].de='Apfelfrucht';remote.words[1].topic='Schule';
 const conflicts=[];
 const result=await mergeAccountState(initial,device,remote,conflict=>{conflicts.push(conflict);return true;});
 assert.deepEqual(conflicts.map(conflict=>[conflict.field,conflict.device,conflict.account]),[['de','der Apfel','Apfelfrucht']]);
 assert.equal(result.words[0].de,'der Apfel');
 assert.equal(result.words[0].topic,'Küche');
 assert.equal(result.words[1].topic,'Schule');
});
