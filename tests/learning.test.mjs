import test from 'node:test';import assert from 'node:assert/strict';
import {judgeAnswer,newDatabase,newWord,migrateDatabase,roundWords,parsePairs,recordAnswer,addPairs,localDay,masteryPool,newMastery,masteredCount,advanceMastery} from '../public/learning-core.js';

function answerMastery(session,correct,random=()=>0){
 session.results.push({id:session.items[session.index].id,correct});
 session.mastery.attempts++;
 return advanceMastery(session,random);
}

test('a correct word returns after either two or three other cards and counts after confirmation',()=>{
 for(const [random,gap] of [[()=>0,2],[()=>.9,3]]){
  const items=Array.from({length:8},(_,index)=>({id:String(index)}));
  const session={items,index:0,results:[],mastery:newMastery(items)};
  const order=[];
  do{
   order.push(session.index);
   if(order.length<=2)assert.equal(masteredCount(session),0);
   assert.ok(order.length<=items.length*2);
  }while(answerMastery(session,true,random));
  assert.equal(order.indexOf(0,1),gap+1);
  assert.equal(session.mastery.attempts,items.length*2);
  assert.equal(masteredCount(session),items.length);
 }
});

test('a large test preserves an upcoming confirmation and requires another correct answer after a miss',()=>{
 const db=newDatabase();
 const words=Array.from({length:1000},(_,i)=>newWord('word '+i,'Wort '+i));
 db.words.push(...words);
 db.tests=[{id:'test',name:'General vocabulary',language:'en',wordIds:words.map(w=>w.id)}];
 Object.assign(db.settings,{target:'test',testId:'test',size:5,topic:'Schule',focus:'difficult'});
 assert.deepEqual(masteryPool(db).map(w=>w.id),words.map(w=>w.id));
 const items=words.map(w=>({id:w.id,from:'de'}));
 db.session={items,index:0,results:[],mastery:newMastery(items),testId:'test',mode:'type'};
 answerMastery(db.session,true);
 const {session}=migrateDatabase(JSON.parse(JSON.stringify(db)));
 assert.deepEqual(session.mastery.reviews,{0:{at:4,confirm:true}});
 assert.equal(session.mode,'type');
 assert.equal(session.items.length,1000);
 assert.equal(masteredCount(session),0);
 assert.equal(session.index,1);
 answerMastery(session,true);
 answerMastery(session,true);
 assert.equal(session.index,0);
 answerMastery(session,false);
 assert.equal(session.mastery.reviews[0].confirm,false);
 while(session.mastery.pending.length){
  assert.ok(session.mastery.attempts<2002);
  answerMastery(session,true);
 }
 assert.equal(masteredCount(session),1000);
 assert.equal(session.mastery.attempts,2002);
 assert.equal(session.mastery.mistakes,1);
});

test('one- and two-word tests complete without filler cards or repeating the same card when an alternative is available',()=>{
 for(const size of [1,2]){
  const items=Array.from({length:size},(_,index)=>({id:String(index)}));
  const session={items,index:0,results:[],mastery:newMastery(items)};
  const order=[];
  do{
   order.push(session.index);
   assert.ok(order.length<=size*2);
  }while(answerMastery(session,true));
  assert.deepEqual(order,size===1?[0,0]:[0,1,0,1]);
 }
});

test('restoring an old in-progress test keeps its already completed words',()=>{
 const db=newDatabase();
 const items=db.words.slice(0,3).map(word=>({id:word.id,from:'en'}));
 db.session={items,index:1,results:[],mastery:{pending:[1,2],attempts:2},testId:'test',mode:'type'};
 const {session}=migrateDatabase(db);
 assert.equal(masteredCount(session),1);
 assert.equal(session.mastery.mistakes,1);
 assert.ok(answerMastery(session,true));
 assert.equal(session.index,2);
 assert.equal(session.mastery.reviews[1].confirm,true);
});
test('British and US spelling is accepted, including phrases and verb forms',()=>{for(const [a,b] of [['color','colour'],['neighbors','neighbours'],['to practice','to practise'],['a colorful center','a colourful centre'],['travelling','traveling'],['organized','organised']])assert.equal(judgeAnswer(a,b).correct,true,a);assert.equal(judgeAnswer('color','colour').variant,true);});
test('wrong answers are not accepted by broad spelling guesses',()=>{for(const [a,b] of [['rise','rice'],['neighbor','neighbours'],['quiet','quite'],['house','mouse'],['','colour']])assert.equal(judgeAnswer(a,b).correct,false,a);assert.equal(judgeAnswer('flat','apartment','en',['flat']).correct,true);});
test('German alternative meanings and punctuation are accepted',()=>{assert.equal(judgeAnswer('Die Reise!','Reise; Fahrt','de').correct,true);assert.equal(judgeAnswer('schön','hübsch, schön','de').correct,true);assert.equal(judgeAnswer('beautifull','beautiful').correct,false);});
test('legacy progress and completed last answer survive migration',()=>{const db=newDatabase();db.total=10;db.correct=8;db.words[0].level=3;db.session={items:[{id:db.words[0].id,from:'en'}],results:[{id:db.words[0].id,correct:true}],index:0,mode:'speak',stars:10};const next=migrateDatabase(db);assert.equal(next.total,10);assert.equal(next.words[0].level,3);assert.equal(next.session.mode,'speak');assert.equal(next.session.results.length,1);});
test('rounds respect lesson, size, difficulty, without repeated words',()=>{const db=newDatabase();db.words[0].lesson='Custom';db.words[1].lesson='Custom';db.words[1].lastWrong=true;const result=roundWords(db.words,{lesson:'Custom',focus:'all',size:10});assert.equal(result.length,2);assert.equal(result[0].id,db.words[1].id);assert.equal(new Set(result.map(x=>x.id)).size,2);});
test('import retains irregular verb forms and reports malformed lines',()=>{const result=parsePairs('English\tGerman\nride\trode\tridden\treiten\napple ; Apfel\nbroken');assert.deepEqual(result.pairs,[['ride – rode – ridden','reiten'],['apple','Apfel']]);assert.deepEqual(result.invalid,[4]);});
test('duplicates in same lesson are skipped and learning schedules are real',()=>{const db=newDatabase();assert.equal(addPairs(db,[['apple','Apfel']],'Starter').duplicates,1);const w=newWord('colour','Farbe');db.words.push(w);const now=Date.now();recordAnswer(db,w,true,now,'type');assert.equal(w.due,now+60000);recordAnswer(db,w,false,now,'type');assert.equal(w.due,0);assert.equal(w.lastWrong,true);assert.equal(db.history[localDay(new Date(now))].total,2);});
test('test mode learns only selected words across lessons, ignoring unrelated lesson filter',async()=>{const {learningPool}=await import('../public/learning-core.js');const db=newDatabase();db.words[0].lesson='Unit 1';db.words[1].lesson='Unit 2';db.tests=[{id:'test-1',name:'Freitag',date:'2026-12-04',wordIds:[db.words[0].id,db.words[1].id]}];db.settings={...db.settings,target:'test',testId:'test-1',lesson:'Unrelated',focus:'all'};assert.deepEqual(learningPool(db).map(w=>w.id),db.tests[0].wordIds);const round=roundWords(learningPool(db),{...db.settings,lesson:'',focus:'all'});assert.equal(round.length,2);assert.ok(round.every(w=>db.tests[0].wordIds.includes(w.id)));});
test('saved tests and session identity survive export and migration',async()=>{const {learningPool}=await import('../public/learning-core.js');const db=newDatabase();db.tests=[{id:'test-1',name:'Unit 3',date:'2026-12-04',wordIds:[db.words[0].id,db.words[0].id,'nonexistent']}];db.settings.target='test';db.settings.testId='test-1';const next=migrateDatabase(JSON.parse(JSON.stringify(db)));assert.deepEqual(next.tests[0].wordIds,[db.words[0].id]);assert.equal(next.tests[0].date,'2026-12-04');assert.equal(next.settings.target,'test');assert.equal(learningPool(next).length,1);});
test('a missing or empty test never falls back to the whole vocabulary',async()=>{const {learningPool}=await import('../public/learning-core.js');const db=newDatabase();db.settings.target='test';db.settings.testId='missing';assert.equal(learningPool(db).length,0);db.tests=[{id:'missing',name:'Empty',wordIds:[]}];assert.equal(learningPool(db).length,0);});
test('quiz prefers nearby spellings, excludes accepted alternatives and never repeats options',async()=>{const {choiceAnswers}=await import('../public/learning-core.js');const target=newWord('quiet','ruhig','A'),same=newWord('quiet','leise','B');const words=[target,same,newWord('quite','ziemlich','A'),newWord('quick','schnell','A'),newWord('neighbour','Nachbar','A'),newWord('elephant','Elefant','B')];const answers=choiceAnswers(target,words,'en',[],()=>.5);assert.equal(answers.length,4);assert.equal(new Set(answers).size,4);assert.ok(answers.includes('quite'));assert.ok(answers.includes('quick'));});
test('mixed rounds include new, difficult and previously learned words',()=>{const db=newDatabase();db.words[0].seen=5;db.words[0].mistakes=1;db.words[0].lastWrong=true;db.words[1].seen=5;db.words[1].level=2;const round=roundWords(db.words,{focus:'all',size:5},Date.now(),()=>.5);assert.ok(round.some(w=>w.lastWrong));assert.ok(round.some(w=>w.level===2));assert.ok(round.some(w=>!w.seen));});
test('duplicate imports return existing IDs for attaching them to a test',()=>{const db=newDatabase();const result=addPairs(db,[['apple','Apfel']],'Starter');assert.equal(result.added,0);assert.deepEqual(result.ids,[db.words[0].id]);});
test('manually assigned topics survive account migration and constrain learning pools',async()=>{const {learningPool}=await import('../public/learning-core.js');const db=newDatabase();db.words[0].topic='Küche';db.settings.topic='Küche';const saved=migrateDatabase(db);assert.equal(saved.words[0].topic,'Küche');assert.equal(learningPool(saved).length,1);});
test('completed rounds and effect preferences survive migration',()=>{const db=newDatabase();db.preferences={...db.preferences,motion:false,haptics:false,sound:true,quiet:true,explanations:false,sayings:false,rewardSayings:false};db.recentRound={items:[{id:db.words[0].id,from:'de',choices:['apple']}],results:[{id:db.words[0].id,correct:true}],index:0,mode:'choice',stars:10,challenge:{id:'a'.repeat(32),nickname:'Buddy',correct:1,title:'Test'}};const restored=migrateDatabase(db);assert.equal(restored.recentRound.challenge.correct,1);assert.equal(restored.recentRound.items[0].choices[0],'apple');assert.deepEqual(restored.preferences,db.preferences);});
