import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash, randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import worker from '../server/index.js';
import {newDatabase} from '../public/learning-core.js';

const site = 'https://nocapvocab.example';
const application = 'https://appassets.androidplatform.net';
const sessionPath = '/api/android/session';

function fixture(t) {
 const sqlite = new DatabaseSync(':memory:');
 const pending = [];
 t.after(async () => {await Promise.all(pending); sqlite.close();});
 for (const migration of ['0000_scan_limits', '0001_user_progress', '0004_android_sessions', '0005_android_access']) {
  sqlite.exec(readFileSync(new URL('../drizzle/' + migration + '.sql', import.meta.url), 'utf8'));
 }
 const DB = {prepare(sql) {
  return {bind(...args) {
   return {
    first: async () => sqlite.prepare(sql).get(...args),
    run: async () => sqlite.prepare(sql).run(...args)
   };
  }};
 }};
 const ctx = {waitUntil: promise => pending.push(promise)};
 const key = randomBytes(32).toString('hex');
 const id = createHash('sha256').update(key).digest('hex');
 const request = (path, options) => worker.fetch(new Request(site + path, options), {DB, OPENAI_API_KEY:'test-only'}, ctx);
 const app = (path, method = 'GET', extra = {}) => request(path, {
  method, ...extra, headers:{origin:application, 'X-NoCapVocab-Session':key, ...extra.headers}
 });
 const browser = (path, method = 'GET', user = 'learner', origin = site) => request(path, {
  method, headers:{origin, 'oai-authenticated-user-id':user, 'oai-authenticated-user-full-name':'Testperson',...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},
  ...(method==='POST'?{body:'kind=personal'}:{})
 });
 return {sqlite, key, id, request, app, browser};
}

test('Android pairs through the browser and shares the same account and AI permissions', async t => {
 const {app, browser, id, key, request, sqlite} = fixture(t);
 const preflight = await request('/api/account', {method:'OPTIONS', headers:{origin:application}});
 assert.equal(preflight.status, 204);
 assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), application);
 assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /X-NoCapVocab-Session/i);

 const started = await app(sessionPath, 'POST');
 assert.equal(started.status, 201);
 assert.equal((await started.json()).id, id);
 assert.equal(sqlite.prepare('SELECT id FROM android_sessions').get().id, id);
 assert.notEqual(key, id);
 const link = '/android/connect?id=' + id;
 assert.match(await (await browser(link, 'GET', '')).text(), /signin-with-chatgpt/);
 assert.equal((await app('/api/account')).status, 401);
 assert.equal((await app(sessionPath).then(r=>r.json())).status, 'pending');
 const approval = await browser(link);
 assert.equal(approval.headers.get('Referrer-Policy'), 'same-origin');
 assert.match(await approval.text(), new RegExp(id.slice(0, 6).toUpperCase()));
 assert.equal((await browser(link, 'POST', 'learner', 'null')).status, 403);
 assert.equal((await browser(link, 'POST', 'learner', 'https://elsewhere.example')).status, 403);
 assert.equal((await browser(link, 'POST', '')).status, 401);
 assert.equal((await browser(link, 'POST')).status, 200);
 assert.equal((await browser(link, 'POST', 'another')).status, 410);
 assert.equal((await app(sessionPath).then(r=>r.json())).status, 'connected');

 const wrongKey = await app('/api/account', 'GET', {headers:{'X-NoCapVocab-Session':id}});
 assert.equal(wrongKey.status, 401);
 const account = await app('/api/account').then(r=>r.json());
 assert.equal(account.user.id, 'learner');
 assert.equal(account.user.name, 'Testperson');
 assert.equal(account.state, null);
 const state = newDatabase();
 const update = await app('/api/account', 'PUT', {
  headers:{'Content-Type':'application/json'}, body:JSON.stringify({expectedRevision:0, state})
 });
 assert.equal(update.status, 200);
 const webAccount = await browser('/api/account').then(r=>r.json());
 assert.equal(webAccount.state.words[0].id, state.words[0].id);
 assert.equal((await browser('/api/account','GET','another').then(r=>r.json())).state, null);
 assert.equal((await app('/api/scan/status').then(r=>r.json())).authenticated, true);
 assert.equal((await app('/api/education', 'POST', {headers:{'Content-Type':'application/json'}, body:'{}'})).status, 400);
 assert.equal((await app(sessionPath, 'DELETE')).status, 204);
 assert.equal((await app('/api/account')).status, 401);
 assert.equal((await app('/api/scan/status').then(r=>r.json())).authenticated, false);
 assert.equal((await browser('/api/account').then(r=>r.json())).revision, 1);
});

test('expired Android pairing cannot be approved and other web origins are denied', async t => {
 const {app, browser, id, key, request, sqlite} = fixture(t);
 assert.equal((await app(sessionPath, 'POST')).status, 201);
 sqlite.prepare('UPDATE android_sessions SET expires_at = 0').run();
 assert.equal((await browser('/android/connect?id=' + id, 'POST')).status, 410);
 assert.equal((await app(sessionPath)).status, 404);
 const denied = await request(sessionPath, {headers:{origin:site, 'X-NoCapVocab-Session':key}});
 assert.equal(denied.status, 403);
 assert.equal(denied.headers.has('Access-Control-Allow-Origin'), false);
});

test('a code from another device links the same account without a browser on the APK',async t=>{
 const {app,browser,request,sqlite}=fixture(t);
 const codeRequest=(action,kind,user='learner',origin=site)=>request('/api/android/code',{
  method:'POST',headers:{origin,'Content-Type':'application/json','oai-authenticated-user-id':user},
  body:JSON.stringify({action,kind})
 });
 assert.equal((await codeRequest('issue','child','')).status,401);
 assert.equal((await codeRequest('issue','child','learner','https://elsewhere.example')).status,403);
 const state=newDatabase();
 sqlite.prepare('INSERT INTO user_progress(user_id,state,revision,updated_at) VALUES (?,?,1,?)')
  .run('learner',JSON.stringify(state),Date.now());
 const issue=await codeRequest('issue','child');
 assert.equal(issue.status,200);
 const code=(await issue.json()).code;
 const claim=()=>app(sessionPath+'/claim','POST',{headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
 assert.equal((await claim()).status,200);
 assert.equal((await claim()).status,400);
 const account=await app('/api/account').then(r=>r.json());
 assert.equal(account.user.ai,false);
 assert.equal(account.state.words[0].id,state.words[0].id);
 assert.equal((await app('/api/scan/status').then(r=>r.json())).configured,false);
 assert.equal((await app('/api/education','POST')).status,403);
 assert.equal((await app('/api/scan','POST')).status,403);
 assert.equal((await codeRequest('disconnect-all',null)).status,200);
 assert.equal((await app('/api/account')).status,401);
 assert.equal((await browser('/api/account').then(r=>r.json())).state.words[0].id,state.words[0].id);

 const adult=(await (await codeRequest('issue','personal')).json()).code;
 const linked=await app(sessionPath+'/claim','POST',{headers:{'Content-Type':'application/json'},body:JSON.stringify({code:adult})});
 assert.equal(linked.status,200);
 assert.equal((await app('/api/scan/status').then(r=>r.json())).configured,true);
});
