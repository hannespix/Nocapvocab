import {androidApp, apiFetch, publicOrigin, androidOpenLink, shareAvailable, shareLink} from './platform.js';
import {snapshotTest,importSharedTest} from './test-sharing-core.js';
export function initTestSharing(app){
 const make=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
 const dialog=make('dialog',undefined,'test-share-dialog'),heading=make('h2','Geteilte Tests'),close=make('button','Schließen','text-button'),head=make('div',undefined,'dialog-heading'),body=make('div'),status=make('p','','hint');status.setAttribute('role','status');heading.id='testsharetitle';dialog.setAttribute('aria-labelledby',heading.id);head.append(heading,close);dialog.append(head,body,status);document.body.append(dialog);let generation=0;
 close.type='button';close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>generation++);
 const button=(text,handler,cls='secondary')=>{const b=make('button',text,cls);b.type='button';b.onclick=handler;return b;};
 const field=(label,control)=>{const wrap=make('label',label);wrap.append(control);return wrap;};
 const input=(name,max=500)=>{const node=make('input');node.setAttribute('aria-label',name);node.maxLength=max;return node;};
 const linkFor=id=>publicOrigin+'/#test='+id;
 function open(title){generation++;heading.textContent=title;body.replaceChildren();status.textContent='';if(!dialog.open)dialog.showModal();return generation;}
 async function api(path='',data){const actor=app.getStore().user?.id;const response=await apiFetch('/api/test-shares'+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});const result=await response.json();if(actor!==app.getStore().user?.id)throw Error('Das Konto hat sich geändert. Bitte erneut öffnen.');if(!response.ok)throw Error(result.message||'Bitte erneut versuchen.');return result;}
 function signin(id){const link=make('a',androidApp?'Konto verbinden':'Mit ChatGPT anmelden','primary');link.href='/signin-with-chatgpt?return_to='+encodeURIComponent('/#'+(id?'test='+id:'learn'));link.target='_top';body.append(make('p','Zum Veröffentlichen und Antworten brauchst du ein Konto. Eine eigene Kopie kannst du auch ohne Anmeldung speichern.','hint'),link);}
 function linkBox(id){const row=make('div',undefined,'share-link-row'),url=input('Link zum Vokabeltest',1000);url.readOnly=true;url.value=linkFor(id);const copy=button('Link kopieren',async()=>{try{await copyText(url.value);status.textContent='Link kopiert.';}catch{url.focus();url.select();status.textContent='Bitte den markierten Link kopieren.';}});const send=button('Teilen',async()=>{if(!shareAvailable()){copy.click();return;}try{await shareLink({title:'NoCapVocab Vokabeltest',text:'Lerne mit mir diesen Wortschatz.',url:url.value});}catch(error){if(error.name!=='AbortError')status.textContent='Bitte „Link kopieren“ verwenden.';}});row.append(url,copy,send);return row;}
 async function openManager(testId){
  const gen=open('Tests teilen & Rückmeldungen'),db=app.getDB(),test=db.tests.find(t=>t.id===testId);
  if(test){body.append(make('h3',test.name),make('p','Teile eine Kopie dieses Wortschatzes. Freunde lernen mit ihrer eigenen Liste und schicken dir Vorschläge. Jeder mit dem Link kann die Wörter 90 Tage lang sehen. Dein Lernstand und dein Konto werden nicht geteilt.','hint'));
   if(test.sourceShareId)body.append(button('Zum Original & Rückmeldung senden',()=>openShared(test.sourceShareId)));
   const publish=button('Neuen Testlink erstellen',async()=>{publish.disabled=true;status.textContent='Testlink wird erstellt …';try{const snapshot=snapshotTest(app.getDB(),testId);const result=await api('',snapshot);if(gen!==generation)return;body.append(linkBox(result.id));status.textContent='90 Tage gültig. Jeder mit dem Link kann diese Wörter sehen. Spätere Änderungen bleiben in deiner Liste; für einen neuen Stand erstelle einen neuen Link.';}catch(error){if(gen===generation)status.textContent=error.message;}finally{publish.disabled=false;}},'primary');
   if(app.getStore().user)body.append(publish);
  }
  if(!app.getStore().user){signin();return;}
  const list=make('div',undefined,'shared-test-list');body.append(make('h3','Deine veröffentlichten Testlisten'),list);status.textContent='Wird geladen …';
  try{const result=await api();if(gen!==generation)return;const shares=result.shares.filter(s=>!testId||s.testId===testId);status.textContent='';if(!shares.length)list.append(make('p','Noch kein Testlink erstellt. Wähle unter „Spielen → Für einen Test“ deine Liste und tippe auf „Teilen & Rückmeldungen“.','hint'));
   for(const share of shares){const card=make('article',undefined,'share-card');card.append(make('strong',share.title),make('p',share.pending+' offene Rückmeldungen · bis '+new Date(share.expiresAt).toLocaleDateString('de'),'hint'),button('Öffnen & Rückmeldungen',()=>openShared(share.id)),linkBox(share.id));list.append(card);}
   if(!testId){const copies=app.getDB().tests.filter(t=>t.sourceShareId);if(copies.length)body.append(make('h3','Von Freunden übernommen'));for(const copy of copies)body.append(button(copy.name+' · Original öffnen',()=>openShared(copy.sourceShareId)));}
  }catch(error){if(gen===generation)status.textContent=error.message;}
 }
 async function openShared(id){
  const gen=open('Geteilter Vokabeltest');status.textContent='Wortschatz wird geladen …';
  try{
   const result=await api('/'+id);if(gen!==generation)return;const share=result.share;heading.textContent=share.title;status.textContent='';
   body.append(make('p',share.items.length+' Wörter · '+(share.language==='fr'?'Französisch':'Englisch')+(share.date?' · Test am '+new Date(share.date+'T12:00:00').toLocaleDateString('de'):''),'hint'));
   if(!result.isOwner){const existing=app.getDB().tests.find(t=>t.sourceShareId===id);body.append(button(existing?'Meine Kopie lernen':'Als eigenen Test übernehmen',()=>{try{const test=importSharedTest(app.getDB(),share);app.persist();app.render();dialog.close();app.activate(test);app.toast('Eigene Testkopie bereit. Unter „Hinzufügen“ kannst du ihr weitere Wörter zuordnen.');}catch(error){status.textContent=error.message;}},'primary'),make('p','Deine Kopie gehört dir. Ergänzungen und Änderungen daran verändern das Original nicht. Vorschläge sendest du unten ausdrücklich ab.','hint'));}
   const appUrl=androidOpenLink('test',id);if(appUrl){const link=make('a','In NoCapVocab Lernen öffnen','text-button');link.href=appUrl;body.append(link);}
   body.append(linkBox(id));const details=make('details'),summary=make('summary','Wortschatz ansehen'),list=make('div',undefined,'shared-word-list');for(const w of share.items){const row=make('div',undefined,'shared-word');row.append(make('strong',w.en),make('span',w.de));list.append(row);}details.append(summary,list);body.append(details);
   if(!app.getStore().user){signin(id);return;}
   if(!result.isOwner)proposalForm(share,gen);
   const responses=make('div');body.append(make('h3',result.isOwner?'Rückmeldungen deiner Freunde':'Deine Rückmeldungen'),responses);await loadResponses(share,result.isOwner,responses,gen);
  }catch(error){if(gen===generation)status.textContent=error.message;}
 }
 function proposalForm(share,gen){
  const form=make('form',undefined,'suggestion-form'),kind=make('select'),word=make('select'),en=input(share.language==='fr'?'Französisch':'Englisch'),de=input('Deutsch'),note=make('textarea'),nickname=input('Spitzname (optional)',40),submit=make('button','Rückmeldung senden','primary');note.maxLength=800;note.rows=3;submit.type='submit';
  kind.append(new Option('Ein Wort fehlt','add'),new Option('Ein Wort ist falsch','correct'),new Option('Nur eine Nachricht','message'));word.append(...share.items.map(w=>new Option(w.en+' · '+w.de,w.id)));
  const wordField=field('Welches Wort?',word),foreignField=field(share.language==='fr'?'Französisch':'Englisch',en),deField=field('Deutsch',de);form.append(make('h3','Etwas fehlt oder stimmt nicht?'),field('Deine Rückmeldung',kind),wordField,foreignField,deField,field('Nachricht (optional)',note),field('Spitzname (optional)',nickname),submit);
  let requestId=crypto.randomUUID().replaceAll('-','');
  const changeKind=()=>{wordField.hidden=kind.value!=='correct';foreignField.hidden=deField.hidden=kind.value==='message';en.required=de.required=kind.value!=='message';note.required=kind.value==='message';if(kind.value==='correct'){const original=share.items.find(w=>w.id===word.value);en.value=original?.en||'';de.value=original?.de||'';}else{en.value='';de.value='';}};kind.onchange=changeKind;word.onchange=changeKind;changeKind();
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
 return {openShared,close(){generation++;dialog.close();}};
}
