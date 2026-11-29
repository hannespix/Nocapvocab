import {migrateDatabase} from '../public/learning-core.js';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function accountBody(request){const max=1250000;if(Number(request.headers.get('content-length'))>max)throw Error('large');const reader=request.body?.getReader();if(!reader)throw Error('empty');let length=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>max){await reader.cancel();throw Error('large');}chunks.push(value);}const bytes=new Uint8Array(length);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return JSON.parse(new TextDecoder().decode(bytes));}
export async function handleAccount(request,env,allowAI=true){
 const id=request.headers.get('oai-authenticated-user-id');if(!id)return reply({authenticated:false},401);
 if(!env.DB)return reply({message:'Dein Konto ist gerade nicht erreichbar. Dein Lernstand bleibt auf diesem Gerät erhalten.'},503);
 let name=request.headers.get('oai-authenticated-user-full-name')||'';if(request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){try{name=decodeURIComponent(name);}catch{name='';}}
 const user={id,name,email:request.headers.get('oai-authenticated-user-email')||'',...(allowAI?{}:{ai:false})};
 try{
  if(request.method==='GET'){const row=await env.DB.prepare('SELECT state,revision,updated_at FROM user_progress WHERE user_id=?').bind(id).first();return reply({authenticated:true,user,state:row?JSON.parse(row.state):null,revision:row?.revision||0,updatedAt:row?.updated_at||null});}
  if(request.method!=='PUT')return reply({message:'Nicht unterstützte Anfrage.'},405);
  if(request.headers.get('origin')!==new URL(request.url).origin)return reply({message:'Bitte dein Konto direkt in NoCapVocab öffnen.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply({message:'Ungültiges Format.'},415);
  let body,state;try{body=await accountBody(request);if(!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)throw Error('revision');state=migrateDatabase(body.state);}catch{return reply({message:'Der Lernstand konnte nicht gespeichert werden. Bitte prüfe die importierte Sicherung oder verkleinere sie.'},400);}
  const updated=Date.now();const serialized=JSON.stringify(state);if(serialized.length>1200000)return reply({message:'Deine Sammlung ist zu groß. Bitte sichere sie zuerst als Datei.'},413);
  const row=body.expectedRevision===0?await env.DB.prepare('INSERT INTO user_progress (user_id,state,revision,updated_at) VALUES (?,?,1,?) ON CONFLICT(user_id) DO NOTHING RETURNING revision').bind(id,serialized,updated).first():await env.DB.prepare('UPDATE user_progress SET state=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=? RETURNING revision').bind(serialized,updated,id,body.expectedRevision).first();
  if(!row)return reply({conflict:true,message:'Auf einem anderen Gerät gibt es einen neueren Lernstand. Deine Änderungen sind weiterhin auf diesem Gerät gesichert.'},409);
  return reply({revision:row.revision,updatedAt:updated});
 }catch{return reply({message:'Dein Konto ist gerade nicht erreichbar. Bitte versuche es später erneut.'},503);}
}
