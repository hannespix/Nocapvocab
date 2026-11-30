import {migrateDatabase,assessmentProfile} from '../public/learning-core.js';
import {applyTestSuggestion} from '../public/test-sharing-core.js';
const tsReply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const tsText=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
const tsId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s);
async function tsBody(request){if(!request.headers.get('content-type')?.startsWith('application/json'))throw Error();const reader=request.body?.getReader();if(!reader)throw Error();let size=0,text='';const decoder=new TextDecoder();while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>400000){await reader.cancel();throw Error();}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}
function tsHeader(input){
 if(!input||!tsId(input.testId)||!['en','fr'].includes(input.language)||!tsText(input.title,100))throw Error('Bitte einen Vokabeltest auswählen.');
 return {title:tsText(input.title,100),language:input.language,profile:assessmentProfile(input.profile),date:/^\d{4}-\d{2}-\d{2}$/.test(input.date)?input.date:''};
}
function tsItems(items){
 if(!Array.isArray(items)||!items.length)throw Error('Der Test braucht mindestens ein Wortpaar.');
 const ids=new Set();
 return items.map(w=>{if(!w||!tsId(w.id)||ids.has(w.id)||!tsText(w.en,500)||!tsText(w.de,500))throw Error('Ungültige Wortpaare.');ids.add(w.id);const aliases={};for(const lang of ['en','de'])aliases[lang]=Array.isArray(w.aliases?.[lang])?w.aliases[lang].slice(0,10).map(s=>tsText(s,250)).filter(Boolean):[];return {id:w.id,en:tsText(w.en,500),de:tsText(w.de,500),topic:tsText(w.topic,100),context:tsText(w.context,300),...(w.originalEn&&w.originalEn!==w.en?{originalEn:tsText(w.originalEn,500)}:{}),aliases};});
}
export function cleanTestShare(input){
 return {...tsHeader(input),items:tsItems(input.items)};
}
const tsLinkId=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const TS_LINK_LIFETIME=90*86400000;
const tsProgress=row=>({id:row.id,nextOffset:row.uploaded_items,published:row.total_items===row.uploaded_items,expiresAt:row.expires_at});

async function tsCreate(db,body,owner,now){
 const staged=body?.uploadId!==undefined;
 let payload,total;
 try{
  payload=staged?tsHeader(body):cleanTestShare(body);
  total=staged?body.totalItems:0;
  if(staged&&(!tsLinkId(body.uploadId)||!Number.isSafeInteger(total)||total<1))throw Error('Ungültiger Testlink.');
 }catch(error){return tsReply({message:error.message},400);}
 const token=staged?body.uploadId:crypto.randomUUID().replaceAll('-','');
 const serialized=JSON.stringify(payload),expires=now+(staged?3600000:TS_LINK_LIFETIME);
 const created=await db.prepare('INSERT INTO test_shares (id,owner_id,test_id,payload,created_at,expires_at,total_items) SELECT ?,?,?,?,?,?,? WHERE (SELECT count(*) FROM test_shares WHERE owner_id=? AND created_at>?)<20 AND (SELECT count(*) FROM test_shares WHERE created_at>?)<100 ON CONFLICT(id) DO NOTHING RETURNING id,expires_at,total_items,uploaded_items').bind(token,owner,body.testId,serialized,now,expires,total,owner,now-86400000,now-86400000).first();
 if(created)return tsReply(tsProgress(created),201);
 if(staged){
  const existing=await db.prepare('SELECT * FROM test_shares WHERE id=? AND owner_id=?').bind(token,owner).first();
  if(existing&&existing.test_id===body.testId&&existing.payload===serialized&&existing.total_items===total){
   if(existing.expires_at>now)return tsReply(tsProgress(existing));
   return tsReply({message:'Der Entwurf ist abgelaufen. Bitte den Testlink erneut erstellen.',code:'expired_draft'},410);
  }
 }
 return tsReply({message:'Das Tageslimit für neue Testlinks ist erreicht.'},429);
}

async function tsReadWords(db,id,offset,limit){
 const rows=await db.prepare('SELECT payload FROM test_share_words WHERE share_id=? AND position>=? ORDER BY position LIMIT ?').bind(id,offset,limit).all();
 return rows.results.map(row=>JSON.parse(row.payload));
}

async function tsUpload(db,row,body,now){
 let items,offset=body?.offset;
 try{
  if(!Number.isSafeInteger(offset)||offset<0)throw Error('Ungültige Position.');
  items=tsItems(body.items);
  if(offset+items.length>row.total_items)throw Error('Dieser Abschnitt passt nicht zur Testliste.');
 }catch(error){return tsReply({message:error.message},400);}
 const serialized=JSON.stringify(items),next=offset+items.length;
 if(offset<row.uploaded_items&&next<=row.uploaded_items&&
  JSON.stringify(await tsReadWords(db,row.id,offset,items.length))===serialized)return tsReply(tsProgress(row));
 if(offset!==row.uploaded_items)return tsReply({message:'Die Testliste wurde inzwischen geändert. Bitte erneut versuchen.'},409);
 try{
  const results=await db.batch([
   db.prepare("INSERT INTO test_share_words (share_id,position,word_id,payload) SELECT ?,?+CAST(word.key AS INTEGER),json_extract(word.value,'$.id'),word.value FROM json_each(?) word WHERE EXISTS (SELECT 1 FROM test_shares WHERE id=? AND uploaded_items=? AND expires_at>?)").bind(row.id,offset,serialized,row.id,offset,now),
   db.prepare('UPDATE test_shares SET uploaded_items=?,expires_at=? WHERE id=? AND uploaded_items=? AND expires_at>? RETURNING id,expires_at,total_items,uploaded_items').bind(next,next===row.total_items?now+TS_LINK_LIFETIME:now+3600000,row.id,offset,now)
  ]);
  if(results[1].results.length)return tsReply(tsProgress(results[1].results[0]));
 }catch{return tsReply({message:'Dieser Abschnitt konnte nicht gespeichert werden. Bitte die Wortliste prüfen und erneut versuchen.'},409);}
 return tsReply({message:'Die Testliste wurde inzwischen geändert. Bitte erneut versuchen.'},409);
}

async function tsOriginal(db,row,share,itemId){
 if(!row.total_items||!tsId(itemId))return;
 const found=await db.prepare('SELECT payload FROM test_share_words WHERE share_id=? AND word_id=?').bind(row.id,itemId).first();
 if(found)share.items=[JSON.parse(found.payload)];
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
 if(id&&!tsLinkId(id))return tsReply({message:'Link nicht gefunden.'},404);
 try{
  const now=Date.now();
  if(!id&&request.method==='GET'){
   const rows=await env.DB.prepare("SELECT id,test_id,json_extract(payload,'$.title') AS title,expires_at,(SELECT count(*) FROM test_suggestions WHERE share_id=test_shares.id AND status='pending') AS pending FROM test_shares WHERE owner_id=? AND expires_at>? AND uploaded_items=total_items ORDER BY created_at DESC LIMIT 100").bind(owner,now).all();
   return tsReply({shares:rows.results.map(r=>({id:r.id,testId:r.test_id,title:r.title,expiresAt:r.expires_at,pending:r.pending}))});
  }
  if(!id&&request.method==='POST'){
   let body;try{body=await tsBody(request);}catch{return tsReply({message:'Ungültiger Test.'},400);}
   return await tsCreate(env.DB,body,owner,now);
  }
  const row=await env.DB.prepare('SELECT * FROM test_shares WHERE id=?').bind(id).first();
  if(action==='revoke'&&request.method==='POST'&&!suggestionId){
   if(!row||row.owner_id!==owner)return tsReply({message:'Link nicht gefunden.'},404);
   await env.DB.prepare('UPDATE test_shares SET expires_at=? WHERE id=? AND owner_id=? AND expires_at>?').bind(now,id,owner,now).run();
   return tsReply({revoked:true});
  }
  if(action==='words'&&request.method==='POST'){
   if(!row||row.owner_id!==owner||!row.total_items)return tsReply({message:'Entwurf nicht gefunden.'},404);
   if(row.expires_at<=now)return tsReply({message:'Der Entwurf ist abgelaufen. Bitte den Testlink erneut erstellen.',code:'expired_draft'},410);
   let body;try{body=await tsBody(request);}catch{return tsReply({message:'Dieser Abschnitt konnte nicht gelesen werden.'},400);}
   return await tsUpload(env.DB,row,body,now);
  }
  if(!row||row.expires_at<=now)return tsReply({message:'Dieser Testlink ist abgelaufen oder nicht mehr verfügbar.'},404);
  if(row.uploaded_items!==row.total_items)return tsReply({message:'Dieser Testlink ist noch nicht verfügbar.'},404);
  const share={items:[],...JSON.parse(row.payload),id,testId:row.test_id},isOwner=owner===row.owner_id;
  if(!action&&request.method==='GET'){
   const position=url.searchParams.get('offset'),offset=Number(position);
   const {testId,...publicShare}=share;
   const total=row.total_items||share.items.length;
   if(position!==null){
    if(!/^\d+$/.test(position)||!Number.isSafeInteger(offset)||offset>=total)return tsReply({message:'Dieser Listenabschnitt wurde nicht gefunden.'},404);
    publicShare.items=row.total_items?await tsReadWords(env.DB,id,offset,300):share.items.slice(offset,offset+300);
    const next=offset+publicShare.items.length;
    return tsReply({share:publicShare,isOwner,expiresAt:row.expires_at,wordCount:total,nextOffset:next<total?next:null});
   }
   if(row.total_items)publicShare.items=await tsReadWords(env.DB,id,0,total);
   return tsReply({share:publicShare,isOwner,expiresAt:row.expires_at});
  }
  if(action!=='suggestions')return tsReply({message:'Nicht gefunden.'},404);
  if(!suggestionId&&request.method==='GET'){
   const rows=await env.DB.prepare('SELECT id,nickname,payload,status,reply,created_at FROM test_suggestions WHERE share_id=?'+(isOwner?'':' AND author_id=?')+' ORDER BY created_at DESC LIMIT 200').bind(...(isOwner?[id]:[id,owner])).all();
   return tsReply({isOwner,testId:isOwner?row.test_id:undefined,suggestions:rows.results.map(r=>({...r,payload:JSON.parse(r.payload)}))});
  }
  if(!suggestionId&&request.method==='POST'){
   if(isOwner)return tsReply({message:'Eigene Tests kannst du direkt bearbeiten.'},400);
   let body,payload;try{body=await tsBody(request);if(body?.kind==='correct')await tsOriginal(env.DB,row,share,body.itemId);payload=cleanTestSuggestion(body,share);if(!tsLinkId(body.requestId))throw Error('Ungültige Anfrage.');}catch(e){return tsReply({message:e.message||'Bitte Rückmeldung prüfen.'},400);}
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
   if(suggestion.payload.kind==='correct')await tsOriginal(env.DB,row,share,suggestion.payload.itemId);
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
