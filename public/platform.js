export const androidApp = globalThis.NoCapVocabAndroid;
export const publicOrigin = androidApp ? 'https://vocapybara.pixer.chatgpt.site' : globalThis.location?.origin;
const sessionPath = '/api/android/session';

export function rewardHaptic(milestone) {
 try {
  if (androidApp?.rewardHaptic) androidApp.rewardHaptic(milestone);
  else globalThis.navigator?.vibrate?.(milestone ? [30, 35, 50, 45, 25] : [18, 25, 30]);
 } catch {}
}

function readAndroidSession() {
 if (!androidApp) return null;
 try { return JSON.parse(androidApp.readSession()); }
 catch { return null; }
}

function androidFetch(path, options, key) {
 const headers = new Headers(options.headers);
 if (key) headers.set('X-NoCapVocab-Session', key);
 return fetch(publicOrigin + path, {...options, headers, mode:'cors', credentials:'omit', redirect:'error'});
}

export async function apiFetch(path, options = {}) {
 if (!androidApp) return fetch(path, options);
 const session = readAndroidSession();
 if (path === '/api/account' && (!session?.connected || session.expiresAt <= Date.now())) {
  if (session?.connected) androidApp.saveSession('');
  return Response.json({authenticated:false}, {status:401});
 }
 const response = await androidFetch(path, options, session?.connected ? session.key : null);
 if (path === '/api/account' && response.status === 401 && session?.key === readAndroidSession()?.key) {
  androidApp.saveSession('');
 }
 return response;
}

export async function connectAndroidWithCode(code){
 const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');
 const response=await androidFetch(sessionPath+'/claim',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),signal:AbortSignal.timeout(12000)
 },key);
 const data=await response.json();
 if(!response.ok)throw Error(data.message||'Das Gerät konnte nicht verbunden werden.');
 if(!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now())throw Error('Ungültige Geräteanmeldung.');
 androidApp.saveSession(JSON.stringify({key,expiresAt:data.expiresAt,connected:true}));
}

export async function endAndroidSession() {
 const session = readAndroidSession();
 if (!session) return;
 const response = await androidFetch(sessionPath, {method:'DELETE', signal:AbortSignal.timeout(8000)}, session.key);
 if (!response.ok) throw Error('Abmelden gerade nicht möglich.');
 if (session.key === readAndroidSession()?.key) androidApp.saveSession('');
}

export function shareAvailable() {
 return !!(androidApp || globalThis.navigator?.share);
}

export async function shareLink(details) {
 if (androidApp) androidApp.shareLink(details.title, details.text, details.url);
 else await navigator.share(details);
}

export function androidOpenLink(type, id) {
 if (androidApp || !/Android/i.test(globalThis.navigator?.userAgent || '')) return null;
 return 'nocapvocab-lernen://open/' + type + '/' + id;
}

export async function copyText(text){
 if(androidApp?.copyText){androidApp.copyText(text);return;}
 await navigator.clipboard.writeText(text);
}

let speechRequest=0;
export class AndroidRecognition {
 start(){
  this.id=++speechRequest;
  this.listener=event=>{
   if(event.detail?.id!==this.id)return;
   window.removeEventListener('nocapvocab-speech',this.listener);
   this.listener=null;
   if(event.detail.status==='ok')this.onresult?.({results:[[{transcript:event.detail.text}]]});
   else this.onerror?.({error:event.detail.status});
   this.onend?.();
  };
  window.addEventListener('nocapvocab-speech',this.listener);
  try{androidApp.listen(this.id,this.lang);}
  catch(error){window.removeEventListener('nocapvocab-speech',this.listener);this.listener=null;throw error;}
 }
 abort(){
  if(this.listener)window.removeEventListener('nocapvocab-speech',this.listener);
  this.listener=null;
  androidApp.abortListening();
 }
}
