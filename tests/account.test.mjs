import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {handleAccount} from '../server/account.js';import {newDatabase,recordAnswer,journeyStatus} from '../public/learning-core.js';
function database(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0001_user_progress.sql',import.meta.url),'utf8'));return {sqlite,prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args)}}}}};}
function request(id,body,origin='https://test.example'){return new Request('https://test.example/api/account',{method:body?'PUT':'GET',headers:{'oai-authenticated-user-id':id,'content-type':'application/json',origin},body:body?JSON.stringify(body):undefined});}
test('account requires authenticated visitor and same-origin writes',async()=>{const DB=database();assert.equal((await handleAccount(request(''),{DB})).status,401);assert.equal((await handleAccount(request('a',{expectedRevision:0,state:newDatabase()},'https://evil.example'),{DB})).status,403);DB.sqlite.close();});
test('own records are isolated and stale writes cannot overwrite another device',async()=>{const DB=database(),state=newDatabase();state.words=state.words.slice(0,2);let r=await handleAccount(request('a',{state,expectedRevision:0}),{DB});assert.equal(r.status,200);assert.equal((await r.json()).revision,1);const other=await(await handleAccount(request('b'),{DB})).json();assert.equal(other.state,null);assert.equal((await handleAccount(request('a',{state,expectedRevision:0}),{DB})).status,409);state.total=2;assert.equal((await handleAccount(request('a',{state,expectedRevision:1}),{DB})).status,200);assert.equal((await handleAccount(request('a',{state:{...state,total:99},expectedRevision:1}),{DB})).status,409);const saved=await(await handleAccount(request('a'),{DB})).json();assert.equal(saved.state.total,2);assert.equal(saved.revision,2);DB.sqlite.close();});
test('invalid data is rejected instead of destroying the collection',async()=>{const DB=database();assert.equal((await handleAccount(request('a',{state:{words:[{en:5}]},expectedRevision:0}),{DB})).status,400);assert.equal((await handleAccount(request('a',{state:newDatabase(),expectedRevision:-1}),{DB})).status,400);DB.sqlite.close();});

test('sync from an older APK retains verified test words and ignores old quiz journey points',async t=>{
 const DB=database();
 t.after(()=>DB.sqlite.close());
 const first=newDatabase(),[apple,other]=first.words;
 first.tests=[{id:'a',name:'Test A',language:'en',wordIds:[apple.id,other.id]}];
 recordAnswer(first,apple,true,Date.now(),'type','a');
 recordAnswer(first,other,true,Date.now(),'type','a');
 assert.equal((await handleAccount(request('owner',{state:first,expectedRevision:0}),{DB})).status,200);
 const old=structuredClone(first);
 delete old.recallVersion;
 for(const word of old.words)delete word.recalled;
 delete old.tests[0].recalledWordIds;
 old.words[1].de='Korrigierte Übersetzung';
 old.journey.distance.en=31;
 assert.equal((await handleAccount(request('owner',{state:old,expectedRevision:1}),{DB})).status,200);
 const {state}=await (await handleAccount(request('owner'),{DB})).json();
 assert.equal(state.words[0].recalled,true);
 assert.equal(state.words[1].recalled,undefined);
 assert.equal(journeyStatus(state,'en','a').distance,1);
 assert.equal(journeyStatus(state,'en','').distance,2);
});

test('sync keeps display preferences when an older app saves without them',async t=>{
 const DB=database(),initial=newDatabase();
 t.after(()=>DB.sqlite.close());
 Object.assign(initial.preferences,{explanations:false,sayings:false,rewardSayings:false});
 assert.equal((await handleAccount(request('owner',{state:initial,expectedRevision:0}),{DB})).status,200);
 const legacy=structuredClone(initial);
 for(const key of ['explanations','sayings','rewardSayings'])delete legacy.preferences[key];
 legacy.preferences.sound=true;
 assert.equal((await handleAccount(request('owner',{state:legacy,expectedRevision:1}),{DB})).status,200);
 const saved=await(await handleAccount(request('owner'),{DB})).json();
 assert.deepEqual(saved.state.preferences,{...initial.preferences,sound:true});
 saved.state.preferences.sayings=true;
 assert.equal((await handleAccount(request('owner',{state:saved.state,expectedRevision:2}),{DB})).status,200);
 const updated=await(await handleAccount(request('owner'),{DB})).json();
 assert.deepEqual(updated.state.preferences,{...initial.preferences,sound:true,sayings:true});
});
