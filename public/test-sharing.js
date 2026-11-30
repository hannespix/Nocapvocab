import {audioAction} from './pronunciation.js';
import {assessmentProfile} from './learning-core.js';
import {androidApp, apiFetch, publicOrigin, androidOpenLink, shareAvailable, shareLink, copyText} from './platform.js';
import {snapshotTest,importSharedTest,splitTestShareItems} from './test-sharing-core.js';
export function initTestSharing(app){
 const make=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
 const dialog=make('dialog',undefined,'test-share-dialog'),heading=make('h2','Geteilte Tests'),close=make('button','Schließen','text-button'),head=make('div',undefined,'dialog-heading'),body=make('div'),status=make('p','','hint');status.setAttribute('role','status');heading.id='testsharetitle';dialog.setAttribute('aria-labelledby',heading.id);head.append(heading,close);dialog.append(head,body,status);document.body.append(dialog);let generation=0;
 close.type='button';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{generation++;app.stopSpeech?.();});
 const button=(text,handler,cls='secondary')=>{const b=make('button',text,cls);b.type='button';b.onclick=handler;return b;};
 const field=(label,control)=>{const wrap=make('label',label);wrap.append(control);return wrap;};
 const input=(name,max=500)=>{const node=make('input');node.setAttribute('aria-label',name);node.maxLength=max;return node;};
 const linkFor=id=>publicOrigin+'/#test='+id;
 const profileLabel=(language,value)=>{
  const profile=assessmentProfile(value),foreign=language==='fr'?'Französisch':'Englisch';
  const direction=profile.direction==='de'?'Deutsch → '+foreign:foreign+' → Deutsch';
  const activity={write:'Schreiben',dictate:'Diktieren',forms:'Drei Stammformen'}[profile.activity];
  return [direction,activity,profile.spelling==='strict'?'Wie im Test':'Varianten erlaubt'].join(' · ');
 };

 function open(title){generation++;heading.textContent=title;body.replaceChildren();status.textContent='';if(!dialog.open)dialog.showModal();return generation;}
 async function api(path='',data){const actor=app.getStore().user?.id;const response=await apiFetch('/api/test-shares'+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});const result=await response.json();if(actor!==app.getStore().user?.id)throw Error('Das Konto hat sich geändert. Bitte erneut öffnen.');if(!response.ok)throw Object.assign(Error(result.message||'Bitte erneut versuchen.'),{code:result.code});return result;}
 function signin(id){const link=make('a',androidApp?'Konto verbinden':'Mit ChatGPT anmelden','primary');link.href='/signin-with-chatgpt?return_to='+encodeURIComponent('/#'+(id?'test='+id:'learn'));link.target='_top';body.append(make('p','Zum Veröffentlichen und Antworten brauchst du ein Konto. Eine eigene Kopie kannst du auch ohne Anmeldung speichern.','hint'),link);}
 function linkBox(id){const row=make('div',undefined,'share-link-row'),url=input('Link zum Vokabeltest',1000);url.readOnly=true;url.value=linkFor(id);const copy=button('Link kopieren',async()=>{try{await copyText(url.value);status.textContent='Link kopiert.';}catch{url.focus();url.select();status.textContent='Bitte den markierten Link kopieren.';}});const send=button('Teilen',async()=>{if(!shareAvailable()){copy.click();return;}try{await shareLink({title:'NoCapVocab Vokabeltest',text:'Lerne mit mir diesen Wortschatz.',url:url.value});}catch(error){if(error.name!=='AbortError')status.textContent='Bitte „Link kopieren“ verwenden.';}});row.append(url,copy,send);return row;}
 async function openManager(testId){
  const gen=open('Vokabelliste teilen'),db=app.getDB(),test=db.tests.find(t=>t.id===testId);
  if(test){body.append(make('h3',test.name),make('p','Teile eine Kopie dieses Wortschatzes. Freunde lernen mit ihrer eigenen Liste und schicken dir Vorschläge. Der Link ist 90 Tage gültig und kann vorher deaktiviert werden.','hint'));
   body.append(make('p',profileLabel(test.language,test.profile),'hint'));
   if(test.sourceShareId)body.append(button('Zum Original & Rückmeldung senden',()=>openShared(test.sourceShareId)));
   const output=make('div'),progress=make('p','','hint');
   progress.setAttribute('role','status');
   let draft;
   const publish=button('Neuen Testlink erstellen',async()=>{
    output.replaceChildren();publish.disabled=true;progress.textContent='Testlink wird erstellt …';
    try{
     const snapshot=snapshotTest(app.getDB(),testId),serialized=JSON.stringify(snapshot);
     if(draft?.serialized!==serialized)draft={serialized,id:crypto.randomUUID().replaceAll('-','')};
     const result=await publishSnapshot(snapshot,draft.id,gen,progress);
     if(gen!==generation)return;
     output.append(linkBox(result.id));
     progress.textContent=snapshot.items.length.toLocaleString('de-DE')+' Wörter geteilt · Link 90 Tage gültig.';
     draft=null;
    }catch(error){
     if(error.code==='expired_draft')draft=null;
     if(gen===generation)progress.textContent=error.message;
    }finally{publish.disabled=false;}
   },'primary');
   if(app.getStore().user)body.append(publish,output,progress);
  }
  if(!app.getStore().user){signin();return;}
  const list=make('div',undefined,'shared-test-list');body.append(make('h3','Deine veröffentlichten Testlisten'),list);status.textContent='Wird geladen …';
  try{const result=await api();if(gen!==generation)return;const shares=result.shares.filter(s=>!testId||s.testId===testId);status.textContent='';if(!shares.length)list.append(make('p',testId?'Noch kein Link für diesen Test erstellt.':'Wähle unter „Einstellungen → Tests“ einen Test und tippe auf „Testlink“.','hint'));
   for(const share of shares){const card=make('article',undefined,'share-card');card.append(make('strong',share.title),make('p',share.pending+' offene Rückmeldungen · bis '+new Date(share.expiresAt).toLocaleDateString('de'),'hint'),button('Öffnen & Rückmeldungen',()=>openShared(share.id)),linkBox(share.id));
    const revoke=button('Link deaktivieren',async()=>{
     if(!confirm('Link für „'+share.title+'“ deaktivieren? Bereits gespeicherte Kopien bleiben nutzbar.'))return;
     revoke.disabled=true;
     try{await api('/'+share.id+'/revoke',{});if(gen===generation){card.remove();status.textContent='Testlink deaktiviert.';}}
     catch(error){if(gen===generation)status.textContent=error.message;revoke.disabled=false;}
    },'text-button');
    card.append(revoke);list.append(card);}
   if(!testId){const copies=app.getDB().tests.filter(t=>t.sourceShareId);if(copies.length)body.append(make('h3','Von Freunden übernommen'));for(const copy of copies)body.append(button(copy.name+' · Original öffnen',()=>openShared(copy.sourceShareId)));}
  }catch(error){if(gen===generation)status.textContent=error.message;}
 }
 async function publishSnapshot(snapshot,uploadId,gen,progress){
  const {items,...header}=snapshot,chunks=splitTestShareItems(items);
  if(chunks.length<=1)return api('',snapshot);
  let result=await api('',{...header,uploadId,totalItems:items.length});
  let offset=0;
  for(const chunk of chunks){
   if(gen!==generation)return;
   const next=offset+chunk.length;
   if(next>result.nextOffset){
    result=await api('/'+uploadId+'/words',{offset,items:chunk});
    progress.textContent=result.nextOffset.toLocaleString('de-DE')+' von '+items.length.toLocaleString('de-DE')+' Wörtern gespeichert …';
   }
   offset=next;
  }
  if(!result.published)throw Error('Die Liste ist noch unvollständig. Bitte erneut versuchen.');
  return result;
 }

 function wordPreview(items,language){
  const details=make('details'),summary=make('summary','Wortschatz ansehen'),list=make('div',undefined,'shared-word-list');
  const controls=make('div',undefined,'share-actions'),label=make('span','','hint');
  label.setAttribute('aria-live','polite');
  const size=50;
  let offset=0;
  const previous=button('Zurück',()=>{offset-=size;render();},'text-button');
  const next=button('Weitere Wörter',()=>{offset+=size;render();},'text-button');
  controls.append(previous,label,next);
  function render(){
   const fragment=document.createDocumentFragment();
   const page=items.slice(offset,offset+size);
   for(const w of page){const row=make('div',undefined,'shared-word');row.append(make('strong',w.en),make('span',w.de));if(app.speak)row.append(audioAction(app.speak,w.en.replace(/\s+[–—]\s+/g,'. '),language,{name:w.en+' anhören',compact:true}));fragment.append(row);}
   list.replaceChildren(fragment);
   label.textContent=(offset+1)+'–'+(offset+page.length)+' von '+items.length;
   previous.disabled=offset===0;next.disabled=offset+size>=items.length;
   list.scrollTop=0;
  }
  details.append(summary,list);
  if(items.length>size)details.append(controls);
  details.addEventListener('toggle',()=>{if(details.open&&!list.childElementCount)render();});
  return details;
 }

 async function openShared(id){
  const gen=open('Geteilter Vokabeltest');status.textContent='Wortschatz wird geladen …';
  try{
   const result=await api('/'+id+'?offset=0');if(gen!==generation)return;
   const share=result.share;
   let offset=result.nextOffset;
   while(Number.isSafeInteger(offset)){
    status.textContent=share.items.length+' von '+result.wordCount+' Wörtern geladen …';
    const page=await api('/'+id+'?offset='+offset);
    if(gen!==generation)return;
    if(!page.share.items.length||page.nextOffset!==null&&page.nextOffset<=offset)throw Error('Der Test konnte nicht vollständig geladen werden.');
    share.items.push(...page.share.items);
    offset=page.nextOffset;
   }
   if(Number.isSafeInteger(result.wordCount)&&share.items.length!==result.wordCount)throw Error('Der Test konnte nicht vollständig geladen werden.');
   heading.textContent=share.title;status.textContent='';
   body.append(make('p',share.items.length+' Wörter · '+(share.language==='fr'?'Französisch':'Englisch')+(share.date?' · Test am '+new Date(share.date+'T12:00:00').toLocaleDateString('de'):''),'hint'));
   body.append(make('p',profileLabel(share.language,share.profile),'test-goal'));
   if(!result.isOwner){const existing=app.getDB().tests.find(t=>t.sourceShareId===id);body.append(button(existing?'Meine Kopie lernen':'Als eigenen Test übernehmen',()=>{try{const test=importSharedTest(app.getDB(),share);app.persist();app.render();dialog.close();app.activate(test);app.toast('Eigene Testkopie bereit. Unter „Hinzufügen“ kannst du ihr weitere Wörter zuordnen.');}catch(error){status.textContent=error.message;}},'primary'),make('p','Deine Kopie gehört dir. Ergänzungen und Änderungen daran verändern das Original nicht. Vorschläge sendest du unten ausdrücklich ab.','hint'));}
   const appUrl=androidOpenLink('test',id);if(appUrl){const link=make('a','In NoCapVocab Lernen öffnen','text-button');link.href=appUrl;body.append(link);}
   body.append(linkBox(id),wordPreview(share.items,share.language));
   if(!app.getStore().user){signin(id);return;}
   if(!result.isOwner)proposalForm(share,gen);
   const responses=make('div');body.append(make('h3',result.isOwner?'Rückmeldungen deiner Freunde':'Deine Rückmeldungen'),responses);await loadResponses(share,result.isOwner,responses,gen);
  }catch(error){if(gen===generation)status.textContent=error.message;}
 }
 function proposalForm(share,gen){
  const form=make('form',undefined,'suggestion-form'),kind=make('select'),word=make('select'),en=input(share.language==='fr'?'Französisch':'Englisch'),de=input('Deutsch'),note=make('textarea'),nickname=input('Spitzname (optional)',40),submit=make('button','Rückmeldung senden','primary');note.maxLength=800;note.rows=3;submit.type='submit';
  const search=input('Wort suchen',100);
  search.type='search';
  kind.append(new Option('Ein Wort fehlt','add'),new Option('Ein Wort ist falsch','correct'),new Option('Nur eine Nachricht','message'));
  const searchField=field('Wort suchen',search),wordField=field('Welches Wort?',word),foreignField=field(share.language==='fr'?'Französisch':'Englisch',en),deField=field('Deutsch',de);form.append(make('h3','Etwas fehlt oder stimmt nicht?'),field('Deine Rückmeldung',kind),searchField,wordField,foreignField,deField,field('Nachricht (optional)',note),field('Spitzname (optional)',nickname),submit);
  let requestId=crypto.randomUUID().replaceAll('-','');
  const fill=()=>{
   const original=kind.value==='correct'?share.items.find(w=>w.id===word.value):null;
   en.value=original?.en||'';
   de.value=original?.de||'';
   submit.disabled=kind.value==='correct'&&!original;
  };
  const matchWords=()=>{
   const query=search.value.trim().toLocaleLowerCase();
   const options=share.items.filter(w=>(w.en+' '+w.de).toLocaleLowerCase().includes(query)).slice(0,100);
   word.replaceChildren(...(options.length?options.map(w=>new Option(w.en+' · '+w.de,w.id)):[new Option('Keine passenden Wörter','')]));
   fill();
  };
  kind.onchange=()=>{
   const correcting=kind.value==='correct';
   searchField.hidden=!correcting||share.items.length<=100;wordField.hidden=!correcting;
   foreignField.hidden=deField.hidden=kind.value==='message';en.required=de.required=kind.value!=='message';note.required=kind.value==='message';
   if(correcting)matchWords();else fill();
  };
  search.oninput=matchWords;word.onchange=fill;kind.onchange();
  form.addEventListener('input',()=>requestId=crypto.randomUUID().replaceAll('-',''));
  form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;status.textContent='Rückmeldung wird gesendet …';try{await api('/'+share.id+'/suggestions',{requestId,kind:kind.value,itemId:word.value,en:en.value,de:de.value,comment:note.value,nickname:nickname.value});if(gen!==generation)return;await openShared(share.id);status.textContent='Gesendet! Der Ersteller sieht deinen Vorschlag bei seinen geteilten Tests.';}catch(error){if(gen===generation)status.textContent=error.message;}finally{submit.disabled=false;}};body.append(form);
 }
 async function loadResponses(share,isOwner,list,gen){
  const result=await api('/'+share.id+'/suggestions');if(gen!==generation)return;list.replaceChildren();if(!result.suggestions.length){list.append(make('p','Noch keine Rückmeldungen.','hint'));return;}
  for(const suggestion of result.suggestions){
   const p=suggestion.payload,card=make('article',undefined,'share-card'),labels={pending:'Offen',accepted:p.kind==='message'?'Gelesen':'Übernommen',rejected:'Nicht übernommen'};card.append(make('strong',suggestion.nickname+' · '+labels[suggestion.status]));
   if(p.kind==='correct'){const original=share.items.find(w=>w.id===p.itemId);card.append(make('p','Bisher: '+original.en+' · '+original.de,'hint'));}
   if(p.kind!=='message')card.append(make('p',(p.kind==='add'?'Ergänzung: ':'Vorschlag: ')+p.en+' · '+p.de));if(p.comment)card.append(make('p',p.comment));if(suggestion.reply)card.append(make('p','Antwort: '+suggestion.reply,'reply-note'));
   if(isOwner&&suggestion.status==='pending'){
    const reply=make('textarea');reply.maxLength=800;reply.rows=2;card.append(field('Deine Antwort (optional)',reply));const actions=make('div',undefined,'share-actions');
    const resolve=async state=>{for(const b of actions.querySelectorAll('button'))b.disabled=true;status.textContent='Wird gespeichert …';try{const store=app.getStore();if(state==='accepted'){await store.flush();if(store.dirty||store.saving||!store.verified)throw Error('Bitte zuerst den Lernstand über dein Konto synchronisieren.');if(app.getDB().session)throw Error('Bitte zuerst die laufende Lernrunde abschließen.');}
     await api('/'+share.id+'/suggestions/'+suggestion.id,{status:state,reply:reply.value,expectedRevision:store.revision});await store.refresh();if(gen!==generation)return;app.render();await loadResponses(share,true,list,gen);status.textContent=state==='accepted'?(p.kind==='message'?'Antwort gespeichert.':'Vorschlag übernommen und im Konto gespeichert.'):'Antwort gespeichert. Dein Test bleibt unverändert.';
    }catch(error){if(gen===generation)status.textContent=error.message;}finally{for(const b of actions.querySelectorAll('button'))b.disabled=false;}};
    actions.append(button(p.kind==='message'?'Gelesen & antworten':'In meinen Test übernehmen',()=>resolve('accepted'),'primary'),button('Nicht übernehmen',()=>resolve('rejected')));card.append(actions);
   }list.append(card);
  }
 }
 document.getElementById('sharetest').onclick=()=>openManager(app.getDB().settings.testId);
 document.getElementById('sharedtests').onclick=()=>openManager();
 return {openManager,openShared,close(){generation++;dialog.close();}};
}
