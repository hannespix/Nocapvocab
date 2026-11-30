import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {handleEducation,educationRequest} from '../server/enrich.js';import {newDatabase,migrateDatabase,cleanEducation} from '../public/learning-core.js';
import {CARD_IMPORT_BATCH} from '../public/import-files.js';
function database(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0000_scan_limits.sql',import.meta.url),'utf8').replace('--> statement-breakpoint',''));return {sqlite,prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args),run:async()=>sqlite.prepare(sql).run(...args)}}}}};}
function request(body={word:'test',language:'en'},headers={}){return new Request('https://app.example/api/education',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://app.example','oai-authenticated-user-id':'person-1',...headers},body:JSON.stringify(body)});}
const fixture={valid:true,verbType:'none',translation:'Testübersetzung',topic:'Testthema',partOfSpeech:'Testwortart',explanation:'Simple fixture explanation.',explanationDe:'Prüfdaten für die strukturierte Lernkarte.',memoryTipDe:'Prüfmerkmal.',example:'Example fixture.',exampleDe:'Beispieldaten.',memoryTip:'Prüfmerkmal.',forms:[{label:'Testform',text:'Testwert'}]};
const success=()=>new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(fixture)}]}]}));
test('import batches preserve the requested meaning and ignore invalid or repeated indices',async t=>{
 const DB=database();
 t.after(()=>DB.sqlite.close());
 const words=[{word:'go',meaning:'gehen'},{word:'play',meaning:'spielen'},{word:'blorp',meaning:'Prüfwert'}];
 const forms=[{label:'Base form',text:'go'},{label:'Past simple',text:'went'},{label:'Past participle',text:'gone'}];
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const body=JSON.parse(options.body);
  assert.equal(body.text.format.name,'import_learning_cards');
  assert.deepEqual(JSON.parse(body.input[0].content[0].text),words.map((word,index)=>({index,...word})));
  const answer={cards:[
   {index:1,card:fixture},{index:0,card:{...fixture,verbType:'irregular',forms}},
   {index:0,card:fixture},{index:2,card:{...fixture,valid:false}},{index:9,card:fixture}
  ]};
  return new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(answer)}]}]}));
 });
 const env={DB,OPENAI_API_KEY:'test'};
 assert.equal((await handleEducation(request({language:'en',words:Array(CARD_IMPORT_BATCH+1).fill(words[0])}),env)).status,400);
 const response=await handleEducation(request({language:'en',words}),env);
 assert.equal(response.status,200);
 const {cards}=await response.json();
 assert.deepEqual(cards.map(({index,education})=>[index,education.translation]),[[1,'spielen'],[0,'gehen']]);
 assert.deepEqual(cards[1].education.forms,forms);
});
test('education endpoint rejects unauthenticated, cross-origin and malformed requests before provider use',async t=>{let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return success();});const DB=database(),env={DB,OPENAI_API_KEY:'test'};assert.equal((await handleEducation(request(undefined,{'oai-authenticated-user-id':''}),env)).status,401);assert.equal((await handleEducation(request(undefined,{Origin:'https://other.example'}),env)).status,403);assert.equal((await handleEducation(request({word:'test',language:'xx'}),env)).status,400);assert.equal((await handleEducation(request({word:'x'.repeat(5000),language:'en'}),env)).status,400);assert.equal(calls,0);DB.sqlite.close();});
test('education uses structured output without profile data and is retained in account state',async t=>{const DB=database();t.mock.method(globalThis,'fetch',async(url,options)=>{const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.text.format.strict,true);assert.doesNotMatch(options.body,/person-1/);return success();});const response=await handleEducation(request(),{DB,OPENAI_API_KEY:'test'});assert.equal(response.status,200);const {education}=await response.json();assert.equal(education.source,'ai');const db=newDatabase();db.words[0].education=education;assert.deepEqual(migrateDatabase(db).words[0].education,education);DB.sqlite.close();});
test('billing failure exposes actionable message without provider internals',async t=>{const DB=database();t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({error:{code:'credit_balance_exhausted',message:'secret-detail'}}),{status:429}));const response=await handleEducation(request(),{DB,OPENAI_API_KEY:'test'});assert.equal(response.status,503);const body=await response.text();assert.match(body,/billing_required/);assert.doesNotMatch(body,/secret-detail/);DB.sqlite.close();});
test('refusal or incomplete responses never become a saved learning card',async t=>{const DB=database();t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({status:'completed',output:[{content:[{type:'refusal',refusal:'Declined'}]}]})));assert.equal((await handleEducation(request(),{DB,OPENAI_API_KEY:'test'})).status,422);DB.sqlite.close();});
test('durable education rate limits prevent extra provider requests',async t=>{const DB=database();const day=new Date().toISOString().slice(0,10);DB.sqlite.prepare('INSERT INTO scan_limits VALUES (?,?,?)').run('education:global:'+day,300,Date.now()+86400000);let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return success();});assert.equal((await handleEducation(request(),{DB,OPENAI_API_KEY:'test'})).status,429);assert.equal(calls,0);DB.sqlite.close();});
test('education bounds stored content and selects the requested language',()=>{assert.equal(cleanEducation({explanation:2}),null);const clean=cleanEducation({...fixture,forms:Array(50).fill({label:'x',text:'y'}),explanation:'x'.repeat(3000)});assert.equal(clean.forms.length,14);assert.equal(clean.explanation.length,900);assert.match(educationRequest({word:'test',language:'fr'}).instructions,/exclusivement en français de France/);});
test('new cards preserve target-language explanations and separate German help through migration',async t=>{const DB=database();t.mock.method(globalThis,'fetch',async()=>success());const result=await (await handleEducation(request({word:'learn',language:'en'}),{DB,OPENAI_API_KEY:'test'})).json();assert.equal(result.education.version,3);assert.equal(result.education.explanationLanguage,'en');assert.equal(result.education.explanationDe,fixture.explanationDe);const db=newDatabase();db.words[0].education=result.education;assert.deepEqual(migrateDatabase(db).words[0].education,result.education);DB.sqlite.close();});
test('old German cards are retained and marked for update rather than mislabeled as English',()=>{const card=cleanEducation(fixture);assert.equal(card.version,1);assert.equal(card.explanationLanguage,'de');});
test('regular English verbs never retain unnecessary conjugation rows',async t=>{
 const DB=database();
 const card={...fixture,verbType:'regular',partOfSpeech:'verb',forms:[{label:'present',text:'I play'}]};
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(card)}]}]})));
 const response=await handleEducation(request({word:'play',language:'en'}),{DB,OPENAI_API_KEY:'test'});
 assert.equal(response.status,200);const {education}=await response.json();assert.equal(education.verbType,'regular');assert.deepEqual(education.forms,[]);
 const db=newDatabase();db.words[0].education=education;assert.equal(migrateDatabase(db).words[0].education.verbType,'regular');DB.sqlite.close();
});
test('irregular English cards require exactly three nonempty principal forms',async t=>{
 const DB=database();let forms=[{label:'Base form',text:'go'},{label:'Past simple',text:'went'},{label:'Past participle',text:'gone'}];
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({...fixture,verbType:'irregular',forms})}]}]})));
 let response=await handleEducation(request({word:'go',language:'en'}),{DB,OPENAI_API_KEY:'test'});assert.equal(response.status,200);assert.deepEqual((await response.json()).education.forms,forms);
 forms=[...forms,{label:'Present',text:'I go'}];response=await handleEducation(request({word:'go',language:'en'}),{DB,OPENAI_API_KEY:'test'});assert.equal(response.status,422);DB.sqlite.close();
});


test('French cards and batch requests use a French-only learner prompt and preserve the German help',async t=>{
 const DB=database();
 t.after(()=>DB.sqlite.close());
 const french={...fixture,translation:'Brot',topic:'Essen',partOfSpeech:'nom masculin',
  explanation:'On mange du pain. Le pluriel est pains.',explanationDe:'Brot kann man essen.',
  example:'Je mange du pain.',exampleDe:'Ich esse Brot.',memoryTip:'Pense à la boulangerie.'};
 t.mock.method(globalThis,'fetch',async(_url,{body})=>{
  const {instructions}=JSON.parse(body);
  assert.match(instructions,/exclusivement en français de France/);
  assert.match(instructions,/Réserve l’allemand aux champs translation, topic, explanationDe, exampleDe et memoryTipDe/);
  assert.doesNotMatch(instructions,/English|Base form/);
  return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(french)}]}]});
 });
 const response=await handleEducation(request({word:'le pain',language:'fr'}),{DB,OPENAI_API_KEY:'test'});
 assert.equal(response.status,200);
 const {education}=await response.json();
 assert.equal(education.explanationLanguage,'fr');
 assert.equal(education.explanationLocale,'fr-FR');
 assert.equal(education.explanation,french.explanation);
 assert.equal(education.explanationDe,french.explanationDe);
 const db=newDatabase();
 db.words[0].education=education;
 assert.deepEqual(migrateDatabase(db).words[0].education,education);
 const batch=educationRequest({language:'fr',words:[{word:'le pain',meaning:'Brot'}]});
 assert.match(batch.instructions,/exactement une fiche par entrée/);
 assert.match(batch.instructions,/exclusivement en français de France/);
});
