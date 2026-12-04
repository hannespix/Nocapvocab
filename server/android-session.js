const ANDROID_ORIGIN = 'https://appassets.androidplatform.net';
const ANDROID_SESSION_PATH = '/api/android/session';
const ANDROID_CONNECT_PATH = '/android/connect';
const ANDROID_SESSION_HEADER = 'X-NoCapVocab-Session';
const ANDROID_CONNECT_DURATION = 10 * 60 * 1000;
const ANDROID_SESSION_DURATION = 90 * 86400 * 1000;
const ANDROID_KEY = /^[a-f0-9]{64}$/;

async function androidSessionId(request) {
 const key = request.headers.get(ANDROID_SESSION_HEADER);
 if (!ANDROID_KEY.test(key || '')) return null;
 const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
 return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function androidCors(response) {
 const headers = new Headers(response.headers);
 headers.set('Access-Control-Allow-Origin', ANDROID_ORIGIN);
 headers.set('Access-Control-Expose-Headers', 'Retry-After');
 headers.append('Vary', 'Origin');
 return new Response(response.body, {status: response.status, headers});
}

function androidPreflight() {
 return androidCors(new Response(null, {status: 204, headers: {
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
  'Access-Control-Allow-Headers': 'Content-Type, X-NoCapVocab-Session',
  'Access-Control-Max-Age': '600'
 }}));
}

function androidSessionReply(body, status = 200) {
 return Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
}

async function handleAndroidSession(request, env, waitUntil, takeQuota) {
 if (!env.DB) return androidSessionReply({message: 'Die Anmeldung ist gerade nicht erreichbar.'}, 503);
 const id = await androidSessionId(request);
 if (!id) return androidSessionReply({message: 'Ungültige Anmeldeanfrage.'}, 400);
 const now = Date.now();
 if (request.method === 'POST') {
  const hour = Math.floor(now / 3600000);
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const permitted = await takeQuota(env.DB, 'android:' + hour + ':' + ip, 60, now + 3600000);
  if (!permitted) return androidSessionReply({message: 'Zu viele Anmeldeversuche. Bitte versuche es später erneut.'}, 429);
  waitUntil(env.DB.prepare('DELETE FROM android_sessions WHERE expires_at <= ?').bind(now).run());
  waitUntil(env.DB.prepare('DELETE FROM scan_limits WHERE expires_at <= ?').bind(now).run());
  const expiresAt = now + ANDROID_CONNECT_DURATION;
  const record = await env.DB.prepare('INSERT INTO android_sessions (id, expires_at) VALUES (?, ?) ON CONFLICT(id) DO NOTHING RETURNING id').bind(id, expiresAt).first();
  return record ? androidSessionReply({id, expiresAt}, 201) : androidSessionReply({message: 'Bitte beginne die Anmeldung erneut.'}, 409);
 }
 if (request.method === 'DELETE') {
  await env.DB.prepare('DELETE FROM android_sessions WHERE id = ?').bind(id).run();
  return new Response(null, {status: 204, headers: {'Cache-Control': 'no-store'}});
 }
 if (request.method === 'GET') {
  const row = await env.DB.prepare('SELECT user_id, expires_at FROM android_sessions WHERE id = ? AND expires_at > ?').bind(id, now).first();
  if (!row) return androidSessionReply({status: 'expired'}, 404);
  return androidSessionReply({status: row.user_id ? 'connected' : 'pending', expiresAt: row.expires_at});
 }
 return androidSessionReply({message: 'Nicht unterstützte Anfrage.'}, 405);
}

function androidConnectPage(title, content, status = 200) {
 return new Response(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Vocapybara</title><link rel="stylesheet" href="/android-connect.css"></head><body><main><h1>${title}</h1>${content}</main></body></html>`, {
  status, headers: {
   'Content-Type': 'text/html; charset=utf-8',
   'Cache-Control': 'no-store',
   // A same-origin form POST must send its Origin for the approval check.
   'Referrer-Policy': 'same-origin',
   'X-Content-Type-Options': 'nosniff',
   'Content-Security-Policy': "default-src 'none'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
  }
 });
}

function androidHtmlText(value) {
 return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

async function handleAndroidConnect(request, env, url) {
 if (!env.DB) return androidConnectPage('Anmeldung vorübergehend nicht erreichbar', '<p>Bitte versuche es später in der App erneut.</p>', 503);
 if (request.method !== 'GET' && request.method !== 'POST') return new Response(null, {status: 405});
 if (request.method === 'POST' && request.headers.get('origin') !== url.origin) {
  return androidConnectPage('Bestätigung konnte nicht gesendet werden', '<p>Öffne die Kontoverbindung erneut aus der Vocapybara-App.</p>', 403);
 }
 const id = url.searchParams.get('id');
 if (!ANDROID_KEY.test(id || '')) return androidConnectPage('Ungültiger Anmeldelink', '<p>Beginne die Anmeldung in der Android-App.</p>', 400);
 const now = Date.now();
 const row = await env.DB.prepare('SELECT user_id FROM android_sessions WHERE id = ? AND expires_at > ?').bind(id, now).first();
 if (!row || row.user_id) return androidConnectPage('Anmeldung abgelaufen oder bereits bestätigt', '<p>Wechsle zurück zur App oder starte dort eine neue Anmeldung.</p>', 410);
 const userId = request.headers.get('oai-authenticated-user-id');
 const path = ANDROID_CONNECT_PATH + '?id=' + id;
 if (!userId) {
  if (request.method === 'POST') return new Response(null, {status: 401});
  return androidConnectPage('Android-App anmelden', `<p>Melde dich mit dem ChatGPT-Konto an, das du für Vocapybara im Web verwendest.</p><a href="/signin-with-chatgpt?return_to=${encodeURIComponent(path)}">Mit ChatGPT anmelden</a>`);
 }
 if (request.method === 'GET') {
  const code = id.slice(0, 6).toUpperCase();
  const email = request.headers.get('oai-authenticated-user-email');
  const account = email ? `<p>Aktives ChatGPT-Konto <strong>${androidHtmlText(email)}</strong></p>` : '';
  return androidConnectPage('Gerät verbinden', `<p>Vergleiche diesen Code mit dem Code in deiner Vocapybara-App. Bestätige nur, wenn beide Codes übereinstimmen und du die Anmeldung selbst gestartet hast.</p><p class="code">${code}</p>${account}<form method="post" action="${path}"><button name="kind" value="child">Kindergerät verbinden</button> <button name="kind" value="personal">Eigenes Gerät mit KI verbinden</button></form><a class="secondary" href="/signout-with-chatgpt?return_to=${encodeURIComponent(path)}">Anderes Konto verwenden</a>`);
 }
 const kind = (await request.formData().catch(()=>null))?.get('kind');
 const linked = await env.DB.prepare('UPDATE android_sessions SET user_id = ?, name = ?, name_encoding = ?, email = ?, expires_at = ?, allow_ai = ? WHERE id = ? AND user_id IS NULL AND expires_at > ? RETURNING id')
  .bind(userId, request.headers.get('oai-authenticated-user-full-name') || '', request.headers.get('oai-authenticated-user-full-name-encoding') || '',
   request.headers.get('oai-authenticated-user-email') || '', now + ANDROID_SESSION_DURATION, kind === 'personal' ? 1 : 0, id, now).first();
 if (!linked) return androidConnectPage('Anmeldung abgelaufen oder bereits bestätigt', '<p>Wechsle zurück zur App.</p>', 410);
 return androidConnectPage('Gerät verbunden', '<p>Du kannst jetzt in der Vocapybara-App weiterlernen.</p><a href="nocapvocab-lernen://account/return">Zurück zur App</a>');
}

async function authorizeAndroid(request,env,url){
 const headers=new Headers(request.headers);
 for(const key of ['oai-authenticated-user-id','oai-authenticated-user-full-name',
  'oai-authenticated-user-full-name-encoding','oai-authenticated-user-email'])headers.delete(key);
 const id=await androidSessionId(request);
 const student=env.DB&&id?await env.DB.prepare(
  'SELECT user_id,name,name_encoding,email,allow_ai FROM android_sessions WHERE id=? AND expires_at>? AND user_id IS NOT NULL'
 ).bind(id,Date.now()).first():null;
 if(student){
  headers.set('origin',url.origin);
  headers.set('oai-authenticated-user-id',student.user_id);
  headers.set('oai-authenticated-user-full-name',student.name);
  headers.set('oai-authenticated-user-full-name-encoding',student.name_encoding);
  headers.set('oai-authenticated-user-email',student.email);
 }
 return {request:new Request(request,{headers}),allowAI:student?.allow_ai!==0};
}
export {ANDROID_ORIGIN, ANDROID_SESSION_PATH, ANDROID_CONNECT_PATH, androidCors, androidPreflight, androidSessionReply, handleAndroidSession, handleAndroidConnect, authorizeAndroid};

const ANDROID_CODE_PATH='/api/android/code';
const ANDROID_CLAIM_PATH='/api/android/session/claim';
const CODE_ALPHABET='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

async function readAndroidCodeBody(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))return null;
 try{
  const reader=request.body?.getReader();
  if(!reader)return null;
  const decoder=new TextDecoder();
  let size=0,text='';
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>512){await reader.cancel();return null;}
   text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
 }catch{return null;}
}

async function androidCodeId(code){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)));
 return 'code:'+Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
}

async function handleAndroidCode(request,env,url,waitUntil,takeQuota){
 if(request.method!=='POST')return androidSessionReply({message:'Öffne dein Lernkonto.'},405);
 if(request.headers.get('origin')!==url.origin)return androidSessionReply({message:'Öffne Vocapybara direkt.'},403);
 const owner=request.headers.get('oai-authenticated-user-id');
 if(!owner)return androidSessionReply({message:'Melde dich zuerst im Browser an.'},401);
 if(!env.DB)return androidSessionReply({message:'Die Geräteanmeldung ist gerade nicht erreichbar.'},503);
 const body=await readAndroidCodeBody(request);
 if(body?.action==='disconnect-all'){
  await env.DB.prepare('DELETE FROM android_sessions WHERE user_id=?').bind(owner).run();
  return androidSessionReply({ok:true});
 }
 if(body?.action!=='issue'||!['personal','child'].includes(body.kind)){
  return androidSessionReply({message:'Wähle aus, für wen das Gerät ist.'},400);
 }
 const now=Date.now();
 if(!await takeQuota(env.DB,'android-code:'+Math.floor(now/3600000)+':'+owner,8,now+3600000)){
  return androidSessionReply({message:'Du kannst später einen weiteren Code erstellen.'},429);
 }
 waitUntil(env.DB.prepare('DELETE FROM android_sessions WHERE expires_at <= ?').bind(now).run());
 const code=Array.from(crypto.getRandomValues(new Uint8Array(12)),byte=>CODE_ALPHABET[byte%CODE_ALPHABET.length]).join('');
 await env.DB.prepare('INSERT INTO android_sessions (id,user_id,name,name_encoding,email,expires_at,allow_ai) VALUES (?,?,?,?,?,?,?)')
  .bind(await androidCodeId(code),owner,request.headers.get('oai-authenticated-user-full-name')||'',
   request.headers.get('oai-authenticated-user-full-name-encoding')||'',
   // APK accounts need the learning identity and display name only.
   '',now+ANDROID_CONNECT_DURATION,body.kind==='personal'?1:0).run();
 return androidSessionReply({code:code.match(/.{4}/g).join(' ')});
}

async function claimAndroidCode(request,env){
 if(request.method!=='POST')return androidSessionReply({message:'Öffne die Geräteanmeldung.'},405);
 if(!env.DB)return androidSessionReply({message:'Die Geräteanmeldung ist gerade nicht erreichbar.'},503);
 const key=await androidSessionId(request),body=await readAndroidCodeBody(request);
 const code=typeof body?.code==='string'?body.code.toUpperCase().replace(/[\s-]/g,''):'';
 if(!key||code.length!==12||[...code].some(letter=>!CODE_ALPHABET.includes(letter))){
  return androidSessionReply({message:'Gib den zwölfstelligen Gerätecode ein.'},400);
 }
 const now=Date.now(),expiresAt=now+ANDROID_SESSION_DURATION;
 const claimed=await env.DB.prepare('UPDATE android_sessions SET id=?,expires_at=? WHERE id=? AND expires_at>? AND user_id IS NOT NULL RETURNING id')
  .bind(key,expiresAt,await androidCodeId(code),now).first();
 if(!claimed)return androidSessionReply({message:'Der Code ist abgelaufen oder schon benutzt. Erstelle einen neuen.'},400);
 return androidSessionReply({expiresAt});
}

export {ANDROID_CODE_PATH,ANDROID_CLAIM_PATH,handleAndroidCode,claimAndroidCode};
