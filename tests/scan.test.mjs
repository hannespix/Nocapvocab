import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {scan,validImage,cleanRecognition,upstreamFailure,recognitionRequest,LIMITS} from '../server/index.js';
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=';
function database(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0000_scan_limits.sql',import.meta.url),'utf8').replace('--> statement-breakpoint',''));return {sqlite,prepare(sql){return {bind(...args){return {first:async()=>sqlite.prepare(sql).get(...args),run:async()=>sqlite.prepare(sql).run(...args)}}}}};}
function request(body={image},headers={}){return new Request('https://wokabu.example/api/scan',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://wokabu.example','oai-authenticated-user-id':'person-1',...headers},body:JSON.stringify(body)});}
const data={pairs:[{en:'ride – rode – ridden',de:'reiten',uncertain:false,note:''},{en:'',de:'anrufen',uncertain:true,note:'Grundform unlesbar.'}],warnings:['Eine Stelle ist unscharf.'],quality:'limited'};
const successful=()=>new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(data)}]}]}),{status:200});
test('recognition keeps verb forms and requires review for missing text',()=>{const output=cleanRecognition(data);assert.equal(output.pairs[0].en,'ride – rode – ridden');assert.equal(output.pairs[1].uncertain,true);assert.throws(()=>cleanRecognition({pairs:[],quality:'invented'}));});
test('input accepts image bytes only; no remote URLs or fake PNG',()=>{assert.ok(validImage(image));assert.equal(validImage('https://example.com/photo.png'),false);assert.equal(validImage('data:image/png;base64,aGVsbG8='),false);assert.equal(validImage('data:image/svg+xml;base64,PHN2Zz4='),false);});
test('unauthenticated and cross-origin scans never call provider',async t=>{let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return successful();});const db=database();assert.equal((await scan(request({image},{'oai-authenticated-user-id':''}),{DB:db,OPENAI_API_KEY:'test'})).status,401);assert.equal((await scan(request({image},{Origin:'https://other.example'}),{DB:db,OPENAI_API_KEY:'test'})).status,403);assert.equal(calls,0);db.sqlite.close();});
test('missing configuration fails closed',async()=>{assert.equal((await scan(request(),{})).status,503);});
test('invalid payload does not use quota or provider',async t=>{t.mock.method(globalThis,'fetch',()=>{throw Error('must not call');});const db=database();assert.equal((await scan(request({image:'bad'}),{DB:db,OPENAI_API_KEY:'test'})).status,400);assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM scan_limits').get().n,0);db.sqlite.close();});
test('successful scan uses fixed model/schema and preserves associations',async t=>{t.mock.method(globalThis,'fetch',async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');const payload=JSON.parse(options.body);assert.equal(payload.store,false);assert.equal(payload.text.format.strict,true);assert.equal(payload.input[0].content[1].detail,'high');return successful();});const db=database();const r=await scan(request(),{DB:db,OPENAI_API_KEY:'test'});assert.equal(r.status,200);assert.deepEqual(await r.json(),data);db.sqlite.close();});
test('provider quota error has useful message and leaks no provider data',async t=>{t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({error:{code:'credit_balance_exhausted',type:'insufficient_quota',message:'private provider details'}}),{status:429}));const db=database();const r=await scan(request(),{DB:db,OPENAI_API_KEY:'test'});assert.equal(r.status,503);const body=await r.text();assert.match(body,/billing_required/);assert.doesNotMatch(body,/private provider details/);db.sqlite.close();});
test('durable global daily cap stops provider requests',async t=>{let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return successful();});const db=database();const day=new Date().toISOString().slice(0,10);db.sqlite.prepare('INSERT INTO scan_limits VALUES (?, ?, ?)').run('global:'+day,LIMITS.global,Date.now()+86400000);const r=await scan(request(),{DB:db,OPENAI_API_KEY:'test'});assert.equal(r.status,429);assert.equal((await r.json()).error,'global_limit');assert.equal(calls,0);db.sqlite.close();});
test('minute cap persists across separate handler calls',async t=>{let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return successful();});const db=database();for(let n=0;n<LIMITS.minute;n++)assert.equal((await scan(request(),{DB:db,OPENAI_API_KEY:'test'})).status,200);assert.equal((await scan(request(),{DB:db,OPENAI_API_KEY:'test'})).status,429);assert.equal(calls,LIMITS.minute);db.sqlite.close();});
test('unfinished or malformed AI output is never accepted',async t=>{t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({status:'incomplete',output:[]}),{status:200}));const db=database();assert.equal((await scan(request(),{DB:db,OPENAI_API_KEY:'test'})).status,422);db.sqlite.close();});
test('service worker excludes API and sign-in routes from cache',()=>{const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');assert.match(sw,/!ASSETS\.includes/);assert.doesNotMatch(sw,/ASSETS=\[[^\]]*(api\/|signin)/);});

test('PDF extraction uses a validated inline document, French schema and topic suggestions',async t=>{
 const document={extension:'pdf',base64:Buffer.from('%PDF-1.7\n% fixture').toString('base64')};
 const result={pairs:[{en:'la poire',de:'Birne',note:'',uncertain:false,topic:'Küche'}],warnings:[],quality:'good'};
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const payload=JSON.parse(options.body);
  assert.equal(payload.store,false);
  assert.match(payload.instructions,/Französisch/);
  assert.match(payload.instructions,/„Vorschlag“/);
  assert.ok(payload.text.format.schema.properties.pairs.items.required.includes('topic'));
  assert.deepEqual(payload.input[0].content[1],{
   type:'input_file', filename:'vocabulary.pdf', file_data:'data:application/pdf;base64,'+document.base64
  });
  return Response.json({status:'completed',output:[{content:[{type:'output_text', text:JSON.stringify(result)}]}]});
 });
 const db=database();
 const response=await scan(request({document,suggest:true,language:'fr'}),{DB:db,OPENAI_API_KEY:'test'});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),result);
 db.sqlite.close();
});

test('scan rejects mismatched document formats and multiple input types before charging quota',async t=>{
 t.mock.method(globalThis,'fetch',()=>{throw Error('must not call');});
 const db=database();
 for(const body of [
  {document:{extension:'pdf',base64:Buffer.from('not a pdf').toString('base64')}},
  {document:{extension:'zip',base64:Buffer.from('%PDF-1.7\n').toString('base64')}},
  {text:'apple ; Apfel',image}
 ])assert.equal((await scan(request(body),{DB:db,OPENAI_API_KEY:'test'})).status,400);
 assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM scan_limits').get().n,0);
 db.sqlite.close();
});

test('document sections support more than 100 pairs and do not exhaust the photo allowance',async t=>{
 const docData={quality:'good',warnings:[],more:false,pairs:Array.from({length:140},(_,i)=>({
  en:'term '+i,de:'Wort '+i,topic:'Schule',uncertain:false,note:''
 }))};
 t.mock.method(globalThis,'fetch',async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(docData)}]}]}));
 const db=database();
 for(let i=0;i<12;i++){
  const response=await scan(request({text:'Section '+i}),{DB:db,OPENAI_API_KEY:'test'});
  assert.equal(response.status,200);
  assert.equal((await response.json()).pairs.length,140);
 }
 assert.equal(db.sqlite.prepare("SELECT count(*) AS n FROM scan_limits WHERE bucket LIKE 'user:%'").get().n,0);
 db.sqlite.close();
});

test('a photographed book page receives contextual vocabulary instructions and supported examples',async t=>{
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const payload=JSON.parse(options.body);
  assert.equal(payload.text.format.name,'vocabulary_book_page');
  assert.match(payload.instructions,/Grundform/);
  assert.match(payload.instructions,/keine Sätze aus dem Buch/);
  assert.equal(payload.input[0].content[1].type,'input_image');
  return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({
   pairs:[{en:'to shelter',de:'Schutz suchen',note:'We shelter under the bridge.',topic:'Natur',uncertain:false}],
   warnings:[],quality:'good',more:false
  })}]}]});
 });
 const db=database();
 const response=await scan(request({image,book:true}),{DB:db,OPENAI_API_KEY:'test'});
 assert.equal(response.status,200);
 assert.equal((await response.json()).pairs[0].note,'We shelter under the bridge.');
 db.sqlite.close();
});
