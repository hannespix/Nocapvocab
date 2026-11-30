import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {newDatabase,newWord,migrateDatabase,recordAnswer,journeyStatus,assessmentProfile} from '../public/learning-core.js';
import {captureJourneyChapters,chaptersFor,cleanStoryEntry,fallbackChapter,mergeStoryBook,storyMilestones} from '../public/story-core.js';
import {chapterRequest,handleJourneyChapter} from '../server/journey-chapters.js';

const makeChapter=(overrides={})=>({
 title:'Eine Pause mit Pinguin',
 paragraphs:['Lumi findet auf dem Schulhof ein pencil. Auf einem Schild steht: We need a teacher.',
  'Die Karte steckt in einem book. Lumi schiebt das Buch um, tippt auf den richtigen Knopf und kassiert einen Stempel.'],
 ending:'Hinter der Tafel klackert eine zweite Tür.',
 recap:'Lumi hat einen Hinweis gefunden. Hinter der Tafel ist eine zweite Tür.',
 ...overrides
});
const words=[{term:'pencil',meaning:'Bleistift'},{term:'teacher',meaning:'Lehrkraft'},{term:'book',meaning:'Buch'}];
const payload={language:'en',testId:'unit-school',step:1,avatar:'fox',theme:'Schule',words};
const answer=(db,word,mode)=>
 recordAnswer(db,word,true,Date.now(),mode,'unit-school',{from:'de',profile:db.tests[0].profile,scoped:true});

test('only earned milestone progress captures a book chapter and only that test contributes words',()=>{
 const db=newDatabase();
 const pencil=newWord('pencil','Bleistift','Schule');
 const unrelated={...newWord('railway','Eisenbahn'),recalled:true};
 db.words=[pencil,unrelated];
 db.tests=[{id:'unit-school',language:'en',name:'Schule',wordIds:[pencil.id],profile:assessmentProfile(),proof:{}}];
 db.settings.target='test';db.settings.testId='unit-school';db.journey.avatar='fox';
 const before=journeyStatus(db);
 answer(db,pencil,'choice');
 assert.deepEqual(captureJourneyChapters(db,'en',before,journeyStatus(db),pencil.id),[]);
 answer(db,pencil,'type');
 const ready=journeyStatus(db);
 assert.deepEqual(captureJourneyChapters(db,'en',before,ready,pencil.id),['en:test:unit-school:5']);
 assert.deepEqual(captureJourneyChapters(db,'en',before,ready,pencil.id),[]);
 const [story]=chaptersFor(migrateDatabase(db).storyBook,'en','unit-school');
 assert.equal(story.avatar,'fox');
 assert.equal(story.theme,'Schule');
 assert.deepEqual(story.words,[{term:'pencil',meaning:'Bleistift'}]);
 assert.equal(chaptersFor(db.storyBook,'fr','unit-school').length,0);
});

test('language tours unlock again on later laps and the local story evolves between stops',()=>{
 assert.deepEqual(storyMilestones({distance:19},{distance:21}),[1]);
 assert.deepEqual(storyMilestones({distance:99},{distance:100}),[5]);
 assert.deepEqual(storyMilestones({distance:119},{distance:122}),[6]);
 const first=cleanStoryEntry(payload),second=cleanStoryEntry({...payload,step:2});
 const a=fallbackChapter(first),b=fallbackChapter(second,a);
 assert.notEqual(a.title,b.title);
 assert.notEqual(a.ending,b.ending);
 assert.match(b.paragraphs.join(' '),/Flux/);
 assert.match(b.paragraphs.join(' '),/pencil/);
 assert.match(b.paragraphs[0],/London/);
 const online={...first,chapter:makeChapter()};
 assert.equal(mergeStoryBook([first],[second,online])[0].chapter.title,online.chapter.title);
});

test('chapter input shares theme, location and previous narrative without account identifiers or test labels',()=>{
 const entry=cleanStoryEntry(payload),previous={recap:'Eine Tür wurde gefunden.',ending:'Sie klackert.'};
 const request=chapterRequest(entry,previous,'test-model');
 assert.equal(request.store,false);
 const data=JSON.parse(request.input[0].content[0].text);
 assert.equal(data.hero,'Flux');
 assert.equal(data.theme,'Schule');
 assert.deepEqual(data.previous,previous);
 assert.deepEqual(data.words,words);
 assert.doesNotMatch(JSON.stringify(data),/unit-school/);
});

function environment(){
 const database=new DatabaseSync(':memory:');
 database.exec(readFileSync(new URL('../drizzle/0007_journey_chapters.sql',import.meta.url),'utf8'));
 const DB={prepare(sql){return {bind(...args){return {
  first:async()=>database.prepare(sql).get(...args),
  run:async()=>database.prepare(sql).run(...args)
 };}};}};
 return {database,env:{DB,OPENAI_API_KEY:'test-key'}};
}
const post=(data,owner='reader',origin='https://test.example')=>new Request('https://test.example/api/journey-chapter',{
 method:'POST',headers:{origin,'content-type':'application/json',...(owner?{'oai-authenticated-user-id':owner}:{})},body:JSON.stringify(data)
});
const accept=async()=>1;
const modelResult=chapter=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(chapter)}]}]});

test('the server generates a chapter once per account and station, including concurrent requests',async t=>{
 const {database,env}=environment(),realFetch=globalThis.fetch;
 t.after(()=>{globalThis.fetch=realFetch;database.close();});
 let count=0,release,entered;
 const started=new Promise(resolve=>{entered=resolve;});
 const lock=new Promise(resolve=>{release=resolve;});
 globalThis.fetch=async()=>{
  count++;entered();await lock;return modelResult(makeChapter());
 };
 const first=handleJourneyChapter(post(payload),env,null,accept);
 await started;
 assert.equal((await handleJourneyChapter(post(payload),env,null,accept)).status,202);
 release();
 const built=await first;
 assert.equal(built.status,200);
 const cached=await handleJourneyChapter(post(payload),env,null,accept);
 assert.equal((await cached.json()).chapter.title,makeChapter().title);
 assert.equal(count,1);
 assert.equal((await handleJourneyChapter(post(payload,'other-reader'),env,null,accept)).status,200);
 assert.equal(count,2);
});

test('the endpoint rejects missing identity, foreign origins, unsafe data and unusable model output',async t=>{
 const {database,env}=environment(),realFetch=globalThis.fetch;
 t.after(()=>{globalThis.fetch=realFetch;database.close();});
 let calls=0;
 globalThis.fetch=async()=>{calls++;return modelResult(makeChapter({paragraphs:['Ein kleiner Anfang.','Ein kurzer Schluss.']}));};
 assert.equal((await handleJourneyChapter(post(payload,''),env,null,accept)).status,401);
 assert.equal((await handleJourneyChapter(post(payload,'reader','https://elsewhere.example'),env,null,accept)).status,403);
 assert.equal((await handleJourneyChapter(post({...payload,words:[{term:'https://elsewhere.example',meaning:'Link'}]}),env,null,accept)).status,400);
 assert.equal(calls,0);
 assert.equal((await handleJourneyChapter(post(payload),env,null,accept)).status,422);
 assert.equal(database.prepare('SELECT count(*) AS n FROM journey_chapters').get().n,0);
 assert.equal(calls,1);
});
