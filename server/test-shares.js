import {migrateDatabase} from '../public/learning-core.js';
import {applyTestSuggestion} from '../public/test-sharing-core.js';
const tsReply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const tsText=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
const tsId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s);
async function tsBody(request){if(!request.headers.get('content-type')?.startsWith('application/json'))throw Error();const reader=request.body?.getReader();if(!reader)throw Error();let size=0,text='';const decoder=new TextDecoder();while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>400000){await reader.cancel();throw Error();}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
export function cleanTestShare(input){
 if(!input||!tsId(input.testId)||!['en','fr'].includes(input.language)||!Array.isArray(input.items)||!input.items.length||input.items.length>300||!tsText(input.title,100))throw Error('Test mit 1 bis 300 Wörtern erforderlich.');
 const ids=new Set();const items=input.items.map(w=>{if(!w||!tsId(w.id)||ids.has(w.id)||!tsText(w.en,500)||!tsText(w.de,500))throw Error('Ungültige Wortpaare.');ids.add(w.id);const aliases={};for(const lang of ['en','de'])aliases[lang]=Array.isArray(w.aliases?.[lang])?w.aliases[lang].slice(0,10).map(s=>tsText(s,250)).filter(Boolean):[];return {id:w.id,en:tsText(w.en,500),de:tsText(w.de,500),topic:tsText(w.topic,100),aliases};});
 return {title:tsText(input.title,100),language:input.language,date:/^\d{4}-\d{2}-\d{2}$/.test(input.date)?input.date:'',items};
}
export function cleanTestSuggestion(input,share){
 if(!['add','correct','message'].includes(input?.kind))throw Error('Bitte Art der Rückmeldung wählen.');
 const comment=tsText(input.comment,800),en=tsText(input.en,500),de=tsText(input.de,500);
 if(input.kind==='message'&&!comment)throw Error('Bitte eine Nachricht eingeben.');
 if(input.kind!=='message'&&(!en||!de))throw Error('Bitte beide Seiten des Wortpaars angeben.');
 if(input.kind==='correct'&&!share.items.some(w=>w.id===input.itemId))throw Error('Bitte ein Wort aus diesem Test wählen.');
 return {kind:input.kind,itemId:input.kind==='correct'?input.itemId:'',en:input.kind==='message'?'':en,de:input.kind==='message'?'':de,comment};
}
export async function handleTestShares(request,env){
 if(!env.DB)return tsReply({message:'Teilen ist gerade nicht verfügbar.'},503);
 const url=new URL(request.url),parts=url.pathname.split('/').slice(3),[id,action,suggestionId]=parts,owner=request.headers.get('oai-authenticated-user-id');
 if(!['GET','POST'].includes(request.method))return tsReply({message:'Nicht unterstützt.'},405);
 if(request.method==='POST'&&request.headers.get('origin')!==url.origin)return tsReply({message:'Bitte direkt in NoCapVocab öffnen.'},403);
 if((!id||action||request.method==='POST')&&!owner)return tsReply({message:'Zum Teilen und Antworten bitte anmelden.'},401);
 if(id&&!/^[a-f0-9]{32}$/.test(id))return tsReply({message:'Link nicht gefunden.'},404);
 try{
  const now=Date.now();
  if(!id&&request.method==='GET'){
   const rows=await env.DB.prepare('SELECT id,test_id,payload,expires_at,(SELECT count(*) FROM test_suggestions WHERE share_id=test_shares.id AND status=\'pending\') AS pending FROM test_shares WHERE owner_id=? AND expires_at>? ORDER BY created_at DESC LIMIT 100').bind(owner,now).all();
   return tsReply({shares:rows.results.map(r=>({id:r.id,testId:r.test_id,title:JSON.parse(r.payload).title,expiresAt:r.expires_at,pending:r.pending}))});
  }
  if(!id&&request.method==='POST'){
   let body,payload;try{body=await tsBody(request);payload=cleanTestShare(body);}catch(e){return tsReply({message:e.message||'Ungültiger Test.'},400);}
   const token=crypto.randomUUID().replaceAll('-',''),expires=now+90*86400000;
   const created=await env.DB.prepare('INSERT INTO test_shares (id,owner_id,test_id,payload,created_at,expires_at) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM test_shares WHERE owner_id=? AND created_at>?)<20 AND (SELECT count(*) FROM test_shares WHERE created_at>?)<100 RETURNING id').bind(token,owner,body.testId,JSON.stringify(payload),now,expires,owner,now-86400000,now-86400000).first();
   return created?tsReply({id:token,expiresAt:expires},201):tsReply({message:'Das Tageslimit für neue Testlinks ist erreicht.'},429);
  }
  const row=await env.DB.prepare('SELECT * FROM test_shares WHERE id=?').bind(id).first();
  if(!row||row.expires_at<=now)return tsReply({message:'Dieser Testlink ist abgelaufen oder nicht mehr verfügbar.'},404);
  const share={...JSON.parse(row.payload),id,testId:row.test_id},isOwner=owner===row.owner_id;
  if(!action&&request.method==='GET'){const {testId,...publicShare}=share;return tsReply({share:publicShare,isOwner,expiresAt:row.expires_at});}
  if(action!=='suggestions')return tsReply({message:'Nicht gefunden.'},404);
  if(!suggestionId&&request.method==='GET'){
   const rows=await env.DB.prepare('SELECT id,nickname,payload,status,reply,created_at FROM test_suggestions WHERE share_id=?'+(isOwner?'':' AND author_id=?')+' ORDER BY created_at DESC LIMIT 200').bind(...(isOwner?[id]:[id,owner])).all();
   return tsReply({isOwner,testId:isOwner?row.test_id:undefined,suggestions:rows.results.map(r=>({...r,payload:JSON.parse(r.payload)}))});
  }
  if(!suggestionId&&request.method==='POST'){
   if(isOwner)return tsReply({message:'Eigene Tests kannst du direkt bearbeiten.'},400);
   let body,payload;try{body=await tsBody(request);payload=cleanTestSuggestion(body,share);if(!/^[a-f0-9]{32}$/.test(body.requestId))throw Error('Ungültige Anfrage.');}catch(e){return tsReply({message:e.message||'Bitte Rückmeldung prüfen.'},400);}
   const previous=await env.DB.prepare('SELECT id,author_id,share_id FROM test_suggestions WHERE id=?').bind(body.requestId).first();
   if(previous)return previous.author_id===owner&&previous.share_id===id?tsReply({id:previous.id}):tsReply({message:'Bitte erneut versuchen.'},409);
   const created=await env.DB.prepare('INSERT INTO test_suggestions (id,share_id,author_id,nickname,payload,created_at) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM test_suggestions WHERE author_id=? AND created_at>?)<30 AND (SELECT count(*) FROM test_suggestions WHERE share_id=?)<200 RETURNING id').bind(body.requestId,id,owner,tsText(body.nickname,40)||'Lernbuddy',JSON.stringify(payload),now,owner,now-86400000,id).first();
   return created?tsReply({id:created.id},201):tsReply({message:'Das Limit für Rückmeldungen ist erreicht.'},429);
  }
  if(suggestionId&&request.method==='POST'){
   if(!isOwner)return tsReply({message:'Nur der Ersteller kann Rückmeldungen bearbeiten.'},403);
   const suggestion=await env.DB.prepare('SELECT * FROM test_suggestions WHERE id=? AND share_id=?').bind(suggestionId,id).first();if(!suggestion)return tsReply({message:'Rückmeldung nicht gefunden.'},404);
   if(suggestion.status!=='pending')return tsReply({status:suggestion.status});
   let body;try{body=await tsBody(request);if(!['accepted','rejected'].includes(body.status))throw Error();}catch{return tsReply({message:'Ungültige Antwort.'},400);}
   const reply=tsText(body.reply,800);
   if(body.status==='rejected'){
    await env.DB.prepare('UPDATE test_suggestions SET status=?,reply=?,resolved_at=? WHERE id=? AND status=\'pending\'').bind('rejected',reply,now,suggestionId).run();return tsReply({status:'rejected'});
   }
   const account=await env.DB.prepare('SELECT state,revision FROM user_progress WHERE user_id=?').bind(owner).first();
   if(!account||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision!==account.revision)return tsReply({message:'Bitte deinen Lernstand synchronisieren und erneut prüfen.'},409);
   const state=migrateDatabase(JSON.parse(account.state));suggestion.payload=JSON.parse(suggestion.payload);
   try{applyTestSuggestion(state,share,suggestion);}catch(e){return tsReply({message:e.message},409);}
   const serialized=JSON.stringify(state);if(serialized.length>1200000)return tsReply({message:'Deine Sammlung ist zu groß.'},413);
   // Atomic acceptance and learning-state update. Both statements are conditional;
   // a racing revision or already resolved suggestion cannot overwrite new work.
   const results=await env.DB.batch([
    env.DB.prepare('UPDATE user_progress SET state=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=? AND EXISTS (SELECT 1 FROM test_suggestions WHERE id=? AND status=\'pending\') RETURNING revision').bind(serialized,now,owner,account.revision,suggestionId),
    env.DB.prepare('UPDATE test_suggestions SET status=\'accepted\',reply=?,resolved_at=? WHERE id=? AND status=\'pending\' AND EXISTS (SELECT 1 FROM user_progress WHERE user_id=? AND revision=? AND state=?) RETURNING id').bind(reply,now,suggestionId,owner,account.revision+1,serialized)
   ]);
   if(!results[0].results.length||!results[1].results.length)return tsReply({message:'Der Lernstand wurde inzwischen geändert. Bitte aktualisieren.'},409);
   return tsReply({status:'accepted',revision:account.revision+1});
  }
  return tsReply({message:'Nicht unterstützt.'},405);
 }catch{return tsReply({message:'Teilen und Rückmeldungen sind gerade nicht erreichbar. Bitte erneut versuchen.'},503);}
}
