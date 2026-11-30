import {assessmentProfile,verbForms} from '../public/learning-core.js';
const challengeReply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function cleanChallenge(input){
 if(!input||!['choice','type','speak'].includes(input.mode)||!Array.isArray(input.items)||!input.items.length||input.items.length>20)throw Error('invalid');
 const assessment=input.assessment?assessmentProfile(input.assessment):null;
 const clean=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
 const items=input.items.map(w=>{if(!w||!['en','de'].includes(w.from)||!clean(w.en,500)||!clean(w.de,500))throw Error('invalid');const choices=Array.isArray(w.choices)?w.choices.slice(0,4).map(s=>clean(s,500)).filter(Boolean):[];const expected=w.from==='de'?clean(w.en,500).split(/\s+[–—]\s+/)[0].trim():clean(w.de,500);if(input.mode==='choice'&&(!choices.length||!choices.includes(expected)))throw Error('invalid');return {language:w.language==='fr'?'fr':'en',choices,en:clean(w.en,500),de:clean(w.de,500),from:w.from,aliases:{en:Array.isArray(w.aliases?.en)?w.aliases.en.slice(0,10).map(s=>clean(s,250)).filter(Boolean):[],de:Array.isArray(w.aliases?.de)?w.aliases.de.slice(0,10).map(s=>clean(s,250)).filter(Boolean):[]}};});
 if(assessment?.activity==='forms'&&input.mode!=='choice'&&items.some(w=>w.language!=='en'||verbForms(w).length!==3))throw Error('invalid');
 if(items.some(w=>w.language!==items[0].language))throw Error('invalid');
 if(!Number.isInteger(input.correct)||input.correct<0||input.correct>items.length)throw Error('invalid');
 return {...(assessment?{assessment}:{}),language:items[0].language,title:clean(input.title,100)||'Meine Vokabel-Challenge',nickname:clean(input.nickname,40)||'Lernbuddy',mode:input.mode,items,correct:input.correct,total:items.length,reported:true};
}
export async function handleChallenge(request,env,ctx){
 if(!env.DB)return challengeReply({message:'Challenges sind gerade nicht verfügbar.'},503);
 const url=new URL(request.url),id=url.pathname.split('/')[3];
 try{
  if(request.method==='GET'&&id&&/^[a-f0-9]{32}$/.test(id)){const row=await env.DB.prepare('SELECT payload,expires_at FROM challenges WHERE id=?').bind(id).first();if(!row||row.expires_at<Date.now())return challengeReply({message:'Diese Challenge ist abgelaufen oder nicht vorhanden.'},404);return challengeReply({challenge:JSON.parse(row.payload),expiresAt:row.expires_at});}
  if(request.method!=='POST'||id)return challengeReply({message:'Nicht unterstützte Anfrage.'},405);
  if(request.headers.get('origin')!==url.origin)return challengeReply({message:'Bitte die Challenge direkt in NoCapVocab teilen.'},403);
  const owner=request.headers.get('oai-authenticated-user-id');if(!owner)return challengeReply({message:'Zum Teilen bitte mit ChatGPT anmelden. Deine Runde bleibt hier erhalten.'},401);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return challengeReply({message:'Ungültiges Format.'},415);
  let payload;try{if(Number(request.headers.get('content-length'))>25000)throw Error();const reader=request.body?.getReader();if(!reader)throw Error();let bytes=0,text='';const decoder=new TextDecoder();while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.length;if(bytes>25000){await reader.cancel();throw Error();}text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();payload=cleanChallenge(JSON.parse(text));}catch{return challengeReply({message:'Diese Runde konnte nicht geteilt werden. Maximal 20 Wörter pro Challenge.'},400);}
  const now=Date.now(),expires=now+30*86400000,token=crypto.randomUUID().replaceAll('-','');
  const inserted=await env.DB.prepare('INSERT INTO challenges (id,owner_id,payload,created_at,expires_at) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM challenges WHERE owner_id=? AND created_at>?)<20 AND (SELECT count(*) FROM challenges WHERE created_at>?)<100 RETURNING id').bind(token,owner,JSON.stringify(payload),now,expires,owner,now-86400000,now-86400000).first();
  if(!inserted)return challengeReply({message:'Das Tageslimit für neue Challenges ist erreicht. Bereits erstellte Links funktionieren weiter.'},429);
  ctx?.waitUntil(env.DB.prepare('DELETE FROM challenges WHERE expires_at < ?').bind(now).run().catch(()=>{}));
  return challengeReply({id:token,expiresAt:expires},201);
 }catch{return challengeReply({message:'Die Challenge konnte gerade nicht geladen oder gespeichert werden. Bitte später erneut versuchen.'},503);}
}
