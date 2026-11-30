import {audioAction} from './pronunciation.js';
import {apiFetch} from './platform.js';

const pending=new Map();let unavailable='';
export function resetEducation(){pending.clear();unavailable='';}
export async function fetchEducation(word,language,meaning=''){
 if(unavailable)throw Error(unavailable);const key=JSON.stringify([language,word,meaning]);if(pending.has(key))return pending.get(key);
 const request=(async()=>{const response=await apiFetch('/api/education',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({word,language,meaning}),signal:AbortSignal.timeout(40000)});const body=await response.json();if(!response.ok){if(['billing_required','configuration','signin','limit','unavailable'].includes(body.code))unavailable=body.message;throw Error(body.message||'Die Lernkarte konnte nicht geladen werden.');}return body.education;})();pending.set(key,request);try{return await request;}finally{pending.delete(key);}
}
export async function fetchImportCards(words,language){
 const send=()=>apiFetch('/api/education',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({words,language}),signal:AbortSignal.timeout(60000)
 });
 let response=await send();
 const retryAfter=Number(response.headers.get('Retry-After'));
 if(response.status===429&&retryAfter>0&&retryAfter<=60){
  await new Promise(resolve=>setTimeout(resolve,(retryAfter+1)*1000));
  response=await send();
 }
 const body=await response.json();
 if(!response.ok)throw Error(body.message||'Lernkarten konnten gerade nicht erstellt werden.');
 if(!Array.isArray(body.cards))throw Error('Die Lernkarten konnten nicht gelesen werden.');
 return body.cards;
}
export function monolingualExample(example,translation){
 const text=example.trim(),de=translation.trim();if(!de)return text;
 for(const separator of [' – ',' — ',' - ',' / '])if(text.endsWith(separator+de))return text.slice(0,-(separator+de).length).trim();
 return text;
}
export function compactVerbForms(info,language){
 if(language==='en')return info.version>=3&&info.verbType==='irregular'?(info.forms||[]).slice(0,3):[];
 return (info.forms||[]).slice(0,6);
}
export function hasCurrentEducation(word){
 const language=word.language||'en',info=word.education;
 return info?.version===3&&info.explanationLanguage===language&&(language!=='fr'||info.explanationLocale==='fr-FR');
}
export function renderEducation(container,info,language,speak){
 container.replaceChildren();
 const fr=language==='fr',current=fr?hasCurrentEducation({language,education:info}):info.explanationLanguage===language&&info.version>=2;
 const legacyGerman=info.version===1&&info.explanationLanguage==='de';
 const add=(tag,text,cls,parent=container)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;parent.append(e);return e;};
 const listen=(text,label,parent=container,lang=language)=>{
  if(!text?.trim())return;
  const button=audioAction(speak,text,lang,{label,style:'text-button education-audio'});
  parent.append(button);
 };
 if(current){
  const label=!fr&&info.verbType==='regular'?'regular verb':!fr&&info.verbType==='irregular'?'irregular verb':info.partOfSpeech;
  add('p',label,'education-label').lang=language;const explanation=add('p',info.explanation,'education-explanation');explanation.lang=language;listen(info.explanation,fr?'Écouter l’explication':'Listen to the explanation');
 }else if(fr){
  add('p','Cette fiche doit être actualisée en français.','education-note').lang='fr';
 }else if(legacyGerman){
  add('p','This card is still in German.','education-note').lang='en';
 }
 if(current||legacyGerman&&!fr){
  const exampleText=monolingualExample(info.example,info.exampleDe);
  if(exampleText){
   add('blockquote',exampleText,'education-example').lang=language;
   listen(exampleText,fr?'Écouter l’exemple':'Listen to the example');
  }
 }
 const forms=compactVerbForms(info,language);
 if(current&&forms.length){
  let parent=container;
  if(fr){parent=add('details','','education-more');add('summary','Conjugaison','',parent);}
  const list=add('dl','',fr?'verb-forms':'verb-forms verb-principal-forms',parent);list.lang=language;
  const labels=['Base form','Past simple','Past participle'];
  for(const [i,form] of forms.entries()){const group=add('div','','verb-form',list);add('dt',fr?form.label:labels[i],'',group);const value=add('dd',form.text,'',group);
   value.append(audioAction(speak,form.text,language,{name:(fr?'Écouter ':'Listen to ')+form.text,compact:true}));}
  listen(forms.map(f=>f.text).join('. '),fr?'Écouter les formes':'Listen to the three forms',parent);
 }
 if(current&&info.memoryTip){const more=add('details','','education-more');add('summary',fr?'Astuce mémo':'Memory tip','',more);const memory=add('p',info.memoryTip,'education-memory',more);memory.lang=language;listen(info.memoryTip,fr?'Écouter l’astuce':'Listen to the tip',more);}
 const explanationDe=info.explanationDe||(legacyGerman?info.explanation:'');
 const memoryDe=info.memoryTipDe||(legacyGerman?info.memoryTip:'');
 if(info.topic||explanationDe||info.exampleDe||memoryDe){
  const help=add('details','','education-help');help.lang='de';
  add('summary','Deutsch anzeigen','',help);
  if(info.topic)add('p','Thema: '+info.topic,'education-label',help);
  if(explanationDe)add('p',explanationDe,'',help);
  if(info.exampleDe){
   add('p',info.exampleDe,'education-translation',help);
   listen(info.exampleDe,'Deutsches Beispiel anhören',help,'de');
  }
  if(memoryDe)add('p',memoryDe,'',help);
 }
}
