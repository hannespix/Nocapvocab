import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleTestShares,cleanTestShare,cleanTestSuggestion} from '../server/test-shares.js';
import {newDatabase,newWord,migrateDatabase} from '../public/learning-core.js';
import {snapshotTest,importSharedTest,applyTestSuggestion,splitTestShareItems} from '../public/test-sharing-core.js';
function database(){const sqlite=new DatabaseSync(':memory:');for(const name of ['0001_user_progress','0003_test_shares','0006_large_test_shares'])sqlite.exec(readFileSync(new URL('../drizzle/'+name+'.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));return {sqlite,prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args),run:async()=>sqlite.prepare(sql).run(...args),all:async()=>({results:sqlite.prepare(sql).all(...args)}),sql,args}}}},async batch(statements){sqlite.exec('BEGIN');try{const result=statements.map(s=>({results:sqlite.prepare(s.sql).all(...s.args)}));sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};}
const req=(path='',data=null,actor='owner',origin='https://test.example')=>new Request('https://test.example/api/test-shares'+path,{method:data?'POST':'GET',headers:{'oai-authenticated-user-id':actor,origin,'content-type':'application/json'},body:data?JSON.stringify(data):undefined});
function state(){const db=newDatabase();db.words=[newWord('apple','Apfel','Unit 1')];db.tests=[{id:'test-a',language:'en',name:'Unit 1',date:'',wordIds:[db.words[0].id]}];return db;}
async function setup(){const DB=database(),db=state();DB.sqlite.prepare('INSERT INTO user_progress VALUES (?,?,?,?)').run('owner',JSON.stringify(db),1,Date.now());const created=await handleTestShares(req('',snapshotTest(db,'test-a')),{DB});assert.equal(created.status,201);const {id}=await created.json();return {DB,db,id};}
async function suggest(DB,id,fields={}){const requestId=crypto.randomUUID().replaceAll('-','');const response=await handleTestShares(req('/'+id+'/suggestions',{requestId,kind:'add',en:'pear',de:'Birne',comment:'Fehlte noch',nickname:'Buddy',...fields},'friend'),{DB});assert.equal(response.status,201);return (await response.json()).id;}
test('test sharing requires authentication and same origin for writes',async()=>{const DB=database(),body=snapshotTest(state(),'test-a');assert.equal((await handleTestShares(req('',body,''),{DB})).status,401);assert.equal((await handleTestShares(req('',body,'owner','https://other.example'),{DB})).status,403);assert.equal((await handleTestShares(req('',null,''),{DB})).status,401);DB.sqlite.close();});
test('public link includes only selected vocabulary, never progress or owner account',async()=>{const {DB,id}=await setup();const response=await handleTestShares(req('/'+id,null,''),{DB});const text=await response.text();assert.equal(response.status,200);assert.doesNotMatch(text,/owner_id|author_id|testId|stars|revision|travelDay/);assert.equal(JSON.parse(text).share.items[0].en,'apple');DB.sqlite.prepare('UPDATE test_shares SET expires_at=0').run();assert.equal((await handleTestShares(req('/'+id,null,''),{DB})).status,404);DB.sqlite.close();});
test('friends can send private suggestions; only owner or sender can read them',async()=>{const {DB,id}=await setup();await suggest(DB,id);const owner=await (await handleTestShares(req('/'+id+'/suggestions'),{DB})).json();assert.equal(owner.suggestions.length,1);const other=await (await handleTestShares(req('/'+id+'/suggestions',null,'stranger'),{DB})).json();assert.equal(other.suggestions.length,0);assert.equal((await handleTestShares(req('/'+id+'/suggestions',null,''),{DB})).status,401);const sender=await (await handleTestShares(req('/'+id+'/suggestions',null,'friend'),{DB})).json();assert.equal(sender.suggestions.length,1);DB.sqlite.close();});
test('acceptance updates only owners test and returns a visible reply to sender',async()=>{const {DB,id}=await setup();const sid=await suggest(DB,id);assert.equal((await handleTestShares(req('/'+id+'/suggestions/'+sid,{status:'accepted',expectedRevision:1},'friend'),{DB})).status,403);const accepted=await handleTestShares(req('/'+id+'/suggestions/'+sid,{status:'accepted',expectedRevision:1,reply:'Danke, ergänzt!'}),{DB});assert.equal(accepted.status,200);let saved=DB.sqlite.prepare('SELECT * FROM user_progress').get();assert.equal(saved.revision,2);assert.equal(JSON.parse(saved.state).tests[0].wordIds.length,2);assert.equal((await handleTestShares(req('/'+id+'/suggestions/'+sid,{status:'accepted',expectedRevision:1}),{DB})).status,200);saved=DB.sqlite.prepare('SELECT * FROM user_progress').get();assert.equal(saved.revision,2);const sender=await (await handleTestShares(req('/'+id+'/suggestions',null,'friend'),{DB})).json();assert.equal(sender.suggestions[0].reply,'Danke, ergänzt!');assert.equal(sender.suggestions[0].status,'accepted');DB.sqlite.close();});
test('stale revisions and changed original words block acceptance without data loss',async()=>{const {DB,id,db}=await setup();const sid=await suggest(DB,id,{kind:'correct',itemId:db.words[0].id,en:'apple',de:'der Apfel'});assert.equal((await handleTestShares(req('/'+id+'/suggestions/'+sid,{status:'accepted',expectedRevision:0}),{DB})).status,409);db.words[0].de='Frucht';DB.sqlite.prepare('UPDATE user_progress SET state=?').run(JSON.stringify(db));assert.equal((await handleTestShares(req('/'+id+'/suggestions/'+sid,{status:'accepted',expectedRevision:1}),{DB})).status,409);assert.equal(DB.sqlite.prepare('SELECT status FROM test_suggestions').get().status,'pending');assert.equal(JSON.parse(DB.sqlite.prepare('SELECT state FROM user_progress').get().state).words[0].de,'Frucht');DB.sqlite.close();});
test('rejecting a suggestion leaves the vocabulary unchanged',async()=>{const {DB,id}=await setup();const before=DB.sqlite.prepare('SELECT state FROM user_progress').get().state,sid=await suggest(DB,id);assert.equal((await handleTestShares(req('/'+id+'/suggestions/'+sid,{status:'rejected',reply:'Kommt erst nächste Woche.'}),{DB})).status,200);assert.equal(DB.sqlite.prepare('SELECT state FROM user_progress').get().state,before);DB.sqlite.close();});
test('duplicate delivery does not create duplicate suggestions and sender limits persist',async()=>{const {DB,id}=await setup();const payload={requestId:'a'.repeat(32),kind:'message',comment:'Danke!'};assert.equal((await handleTestShares(req('/'+id+'/suggestions',payload,'friend'),{DB})).status,201);assert.equal((await handleTestShares(req('/'+id+'/suggestions',payload,'friend'),{DB})).status,200);assert.equal(DB.sqlite.prepare('SELECT count(*) AS n FROM test_suggestions').get().n,1);for(let i=1;i<30;i++)await suggest(DB,id);assert.equal((await handleTestShares(req('/'+id+'/suggestions',{...payload,requestId:'b'.repeat(32)},'friend'),{DB})).status,429);DB.sqlite.close();});
test('imported tests own their words, survive migration, and repeated imports preserve edits',()=>{const db=state(),snapshot={...cleanTestShare(snapshotTest(db,'test-a')),id:'a'.repeat(32)},test=importSharedTest(db,snapshot);const copied=db.words.find(w=>w.id===test.wordIds[0]);copied.de='der Apfel';assert.equal(db.words[0].de,'Apfel');assert.equal(importSharedTest(db,snapshot).id,test.id);assert.equal(db.tests.length,2);const migrated=migrateDatabase(db);assert.equal(migrated.tests[1].sourceShareId,snapshot.id);assert.equal(importSharedTest(migrated,snapshot).id,test.id);});
test('accepted corrections are scoped to selected test and invalidate old generated explanations',()=>{const db=state(),share=snapshotTest(db,'test-a'),id=db.words[0].id;db.tests.push({id:'test-b',language:'en',name:'Other',wordIds:[id]});db.words[0].education={explanation:'old'};applyTestSuggestion(db,share,{payload:{kind:'correct',itemId:id,en:'apple',de:'der Apfel'}});const corrected=db.words.find(w=>w.id===db.tests[0].wordIds[0]);assert.equal(corrected.de,'der Apfel');assert.equal(corrected.education,null);assert.equal(db.words.find(w=>w.id===db.tests[1].wordIds[0]).de,'Apfel');});
test('empty tests, duplicate word IDs and unrelated suggestions are rejected',()=>{const share=cleanTestShare(snapshotTest(state(),'test-a'));assert.throws(()=>cleanTestShare({...share,testId:'test-a',items:[]}));assert.throws(()=>cleanTestShare({...share,testId:'test-a',items:[share.items[0],share.items[0]]}));assert.throws(()=>cleanTestSuggestion({kind:'correct',itemId:'other',en:'x',de:'y'},share));assert.throws(()=>cleanTestSuggestion({kind:'message',comment:''},share));assert.throws(()=>cleanTestSuggestion({kind:'add',en:'x'},share));});

test('a 744-word test is shared through one link and each word is copied in order',async t=>{
 const DB=database();
 t.after(()=>DB.sqlite.close());
 const db=state();
 db.words=Array.from({length:744},(_,i)=>newWord('Word '+i,'Wort '+i,'Unit 1'));
 db.tests[0].wordIds=db.words.map(word=>word.id);
 const created=await handleTestShares(req('',snapshotTest(db,'test-a')),{DB});
 assert.equal(created.status,201);
 const {id}=await created.json();
 const response=await handleTestShares(req('/'+id,null,''),{DB});
 assert.equal(response.status,200);
 const {share}=await response.json();
 assert.equal(share.items.length,744);
 const recipient=state();
 const copied=importSharedTest(recipient,share);
 assert.equal(copied.wordIds.length,744);
 assert.deepEqual(recipient.words.slice(1).map(word=>word.en),db.words.map(word=>word.en));
});

test('large uploads can resume and publish atomically with complete pagination and corrections',async t=>{
 const DB=database();
 t.after(()=>DB.sqlite.close());
 const db=state();
 db.words=Array.from({length:1200},(_,i)=>({
  ...newWord('Word '+i,'Wort '+i,'Unit 1'),
  aliases:{en:[('älternätive '+i+' ').repeat(12)],de:[('Übersetzung '+i+' ').repeat(12)]}
 }));
 db.tests[0].wordIds=db.words.map(word=>word.id);
 DB.sqlite.prepare('INSERT INTO user_progress VALUES (?,?,?,?)').run('owner',JSON.stringify(db),1,Date.now());
 const {items,...header}=snapshotTest(db,'test-a');
 const chunks=splitTestShareItems(items);
 assert.ok(chunks.length>1);
 const uploadId=crypto.randomUUID().replaceAll('-',''),config={...header,uploadId,totalItems:items.length};
 const send=(offset,items,actor='owner')=>handleTestShares(req('/'+uploadId+'/words',{offset,items},actor),{DB});
 assert.equal((await handleTestShares(req('',config),{DB})).status,201);
 assert.equal((await handleTestShares(req('/'+uploadId,null,''),{DB})).status,404);
 assert.equal((await send(0,chunks[0],'friend')).status,404);
 assert.equal((await send(1,chunks[0])).status,409);
 const first=await send(0,chunks[0]);
 assert.equal(first.status,200);
 assert.equal((await first.json()).nextOffset,chunks[0].length);
 assert.equal((await send(0,chunks[0])).status,200);
 const resumed=await (await handleTestShares(req('',config),{DB})).json();
 assert.equal(resumed.nextOffset,chunks[0].length);
 assert.equal((await (await handleTestShares(req(),{DB})).json()).shares.length,0);
 assert.equal((await send(chunks[0].length,[chunks[0][0]])).status,409);
 let offset=chunks[0].length,finished;
 for(const chunk of chunks.slice(1)){
  const result=await send(offset,chunk);
  assert.equal(result.status,200);
  finished=await result.json();
  offset+=chunk.length;
 }
 assert.equal(finished.published,true);
 assert.equal(finished.nextOffset,1200);
 assert.equal((await (await handleTestShares(req(),{DB})).json()).shares[0].id,uploadId);
 const received=[];
 for(let next=0;next!==null;){
  const result=await handleTestShares(req('/'+uploadId+'?offset='+next,null,''),{DB});
  assert.equal(result.status,200);
  const page=await result.json();
  assert.equal(page.wordCount,1200);
  received.push(...page.share.items);
  next=page.nextOffset;
 }
 assert.deepEqual(received,cleanTestShare({...header,items}).items);
 const last=items.at(-1);
 const sid=await suggest(DB,uploadId,{kind:'correct',itemId:last.id,en:last.en,de:'Letztes Wort'});
 const accepted=await handleTestShares(req('/'+uploadId+'/suggestions/'+sid,{status:'accepted',expectedRevision:1}),{DB});
 assert.equal(accepted.status,200);
 assert.equal(JSON.parse(DB.sqlite.prepare('SELECT state FROM user_progress').get().state).words.at(-1).de,'Letztes Wort');
});

test('the setter can revoke a link and copied tests retain their assessment',async t=>{
 const DB=database();t.after(()=>DB.sqlite.close());
 const db=state(),profile={direction:'en',spelling:'strict',activity:'write'};
 db.tests[0].profile=profile;
 const response=await handleTestShares(req('',snapshotTest(db,'test-a')),{DB});
 const {id}=await response.json();
 const {share}=await (await handleTestShares(req('/'+id,null,''),{DB})).json();
 assert.deepEqual(share.profile,profile);
 const copied=importSharedTest(state(),share);
 assert.deepEqual(copied.profile,profile);
 assert.equal((await handleTestShares(req('/'+id+'/revoke',{},'friend'),{DB})).status,404);
 assert.equal((await handleTestShares(req('/'+id+'/revoke',{}),{DB})).status,200);
 assert.equal((await handleTestShares(req('/'+id,null,''),{DB})).status,404);
 assert.equal(copied.wordIds.length,1);
});
