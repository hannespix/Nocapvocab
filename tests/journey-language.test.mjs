import test from 'node:test';import assert from 'node:assert/strict';
import {newDatabase,newWord,migrateDatabase,recordAnswer,journeyStatus,learningPool,choiceAnswers,judgeAnswer,addPairs,clearWordRecall} from '../public/learning-core.js';
import {cleanChallenge} from '../server/challenges.js';
import {recognitionRequest} from '../server/index.js';
const day=new Date(2026,10,29,12).getTime();
test('journey rewards a correct word once per day including duplicate lessons; wrong answers do not move',()=>{const db=newDatabase(),w=db.words[0];db.words.push(newWord(w.en,w.de,'Other'));recordAnswer(db,w,false,day,'type');assert.equal(journeyStatus(db).distance,0);recordAnswer(db,w,true,day,'type');assert.equal(journeyStatus(db).distance,1);recordAnswer(db,w,true,day,'type');recordAnswer(db,db.words.at(-1),true,day,'type');assert.equal(journeyStatus(db).distance,1);recordAnswer(db,w,true,day+86400000,'type');assert.equal(journeyStatus(db).distance,3);});
test('journey rank never falls after mistakes, reload or a break and both routes count',()=>{const db=newDatabase();db.journey={avatar:'bot',distance:{en:39,fr:1}};const copy=migrateDatabase(db);assert.equal(copy.journey.avatar,'bot');assert.equal(journeyStatus(copy).rank,'Explorer');recordAnswer(copy,copy.words[0],false,day,'type');assert.equal(journeyStatus(copy).rank,'Explorer');assert.equal(journeyStatus(copy,'fr').distance,1);});
test('daily journey claim survives account roundtrip and old collections migrate to English',()=>{const db=newDatabase();delete db.journey;delete db.settings.language;for(const w of db.words)delete w.language;const migrated=migrateDatabase(db);assert.equal(migrated.settings.language,'en');assert.equal(migrated.words[0].language,'en');recordAnswer(migrated,migrated.words[0],true,day,'type');const restored=migrateDatabase(migrated);recordAnswer(restored,restored.words[0],true,day,'type');assert.equal(journeyStatus(restored).distance,1);});
test('French and English imports, learning pools and distractors remain separate',()=>{const db=newDatabase();db.words=[];addPairs(db,[['chat','Chat']], 'Unit','en');db.settings.language='fr';addPairs(db,[['chat','Katze'],['école','Schule']], 'Unit','fr');db.settings.focus='all';assert.equal(learningPool(db).length,2);assert.deepEqual(choiceAnswers(db.words[1],db.words,'de').sort(),['Katze','Schule']);assert.equal(addPairs(db,[['chat','Katze']],'Unit','fr').duplicates,1);});
test('French answers preserve accents and do not apply English regional equivalents',()=>{assert.equal(judgeAnswer('école','école','fr').correct,true);assert.equal(judgeAnswer('ecole','école','fr').correct,false);assert.equal(judgeAnswer('a','à','fr').correct,false);assert.equal(judgeAnswer('color','colour','fr').correct,false);assert.equal(judgeAnswer('l’école',"l'école",'fr').correct,true);});
test('French tests and active session keep their language across migration',()=>{const db=newDatabase(),w=newWord('école','Schule','Unit','fr');db.words.push(w);db.tests.push({id:'fr-test',name:'Test',language:'fr',wordIds:[w.id]});db.settings={...db.settings,target:'test',testId:'fr-test',language:'fr',focus:'all'};db.session={language:'fr',journeyStart:4,items:[{id:w.id,from:'de'}],results:[],index:0,mode:'speak'};const copy=migrateDatabase(db);assert.equal(copy.session.language,'fr');assert.equal(copy.session.journeyStart,4);assert.equal(copy.settings.language,'fr');assert.equal(copy.tests[0].language,'fr');assert.deepEqual(learningPool(copy).map(w=>w.id),[w.id]);});
test('French shared rounds keep their locale and mixed-language rounds are rejected',()=>{const item={en:'école',de:'Schule',from:'de',language:'fr',choices:['école']};const challenge=cleanChallenge({mode:'choice',correct:1,items:[item]});assert.equal(challenge.language,'fr');assert.equal(challenge.items[0].language,'fr');assert.throws(()=>cleanChallenge({mode:'choice',correct:1,items:[item,{...item,language:'en'}]}));assert.equal(cleanChallenge({mode:'choice',correct:1,items:[{...item,language:undefined}]}).language,'en');});
test('French photo requests ask for French, leaving English extraction unchanged',()=>{assert.match(recognitionRequest('test','model','fr').instructions,/französisch-deutsche/);assert.doesNotMatch(recognitionRequest('test','model','fr').instructions,/Simple Past/);assert.match(recognitionRequest('test').instructions,/englisch-deutsche/);});

test('quiz earns XP and practice history without advancing the journey or counting as recall',()=>{
 const db=newDatabase(),word=db.words[0];
 db.tests=[{id:'a',name:'Test A',language:'en',wordIds:[word.id]}];
 Object.assign(db.settings,{target:'test',testId:'a'});
 db.session={mode:'choice',testId:'a',language:'en'};
 recordAnswer(db,word,true,day);
 assert.equal(db.stars,10);
 assert.equal(word.seen,1);
 assert.equal(word.recalled,undefined);
 assert.equal(word.level,0);
 assert.equal(journeyStatus(db).distance,0);
 assert.equal(journeyStatus(db,'en','').distance,0);
 db.session.mode='type';
 recordAnswer(db,word,true,day);
 assert.equal(word.recalled,true);
 assert.equal(journeyStatus(db).distance,1);
 assert.equal(journeyStatus(db).position,100);
 db.session.mode='choice';
 recordAnswer(db,word,false,day);
 assert.equal(word.recalled,true);
 assert.equal(word.level,1);
 assert.equal(word.due,day+60000);
});

test('test journeys are independent and resume with their own recalled words after reload',()=>{
 const source=newDatabase(),[shared,other]=source.words;
 source.tests=[{id:'a',name:'Test A',language:'en',wordIds:[shared.id]},
  {id:'b',name:'Test B',language:'en',wordIds:[shared.id,other.id]}];
 Object.assign(source.settings,{target:'test',testId:'a'});
 recordAnswer(source,shared,true,day,'type','a');
 recordAnswer(source,shared,true,day,'speak','a');
 assert.equal(journeyStatus(source).distance,1);
 assert.equal(journeyStatus(source,'en','').distance,1);
 const db=migrateDatabase(JSON.parse(JSON.stringify(source)));
 db.settings.testId='b';
 assert.equal(journeyStatus(db).testName,'Test B');
 assert.equal(journeyStatus(db).distance,0);
 recordAnswer(db,db.words[0],true,day,'speak','b');
 assert.equal(journeyStatus(db).distance,1);
 assert.equal(journeyStatus(db).position,50);
 assert.equal(journeyStatus(db).nextRemaining,1);
 db.settings.testId='a';
 assert.equal(journeyStatus(db).distance,1);
 clearWordRecall(db,db.words[0]);
 assert.equal(journeyStatus(db).distance,0);
 assert.equal(journeyStatus(db,'en','b').distance,0);
 assert.equal(journeyStatus(db,'en','').distance,1);
});

test('legacy quiz and typed history keep XP and language distances without guessing the answer mode',()=>{
 const old=newDatabase();
 delete old.recallVersion;
 Object.assign(old.words[0],{level:5,seen:10,due:day+86400000,travelDay:'2026-11-29'});
 old.journey.distance.en=50;
 old.stars=150;
 const db=migrateDatabase(old);
 assert.equal(db.words[0].recalled,undefined);
 assert.equal(db.stars,150);
 assert.equal(journeyStatus(db).distance,50);
 assert.ok(learningPool(db,db.settings,day).includes(db.words[0]));
 recordAnswer(db,db.words[0],true,day,'type');
 assert.equal(db.words[0].level,1);
 assert.equal(journeyStatus(db).distance,51);
});
