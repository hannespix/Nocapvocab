import {androidApp,apiFetch} from './platform.js';
import {uiIcon} from './navigation.js';

export const speechLocale={en:'en-GB',fr:'fr-FR',de:'de-DE'};
const previewTexts={
 en:'Hello! Shall we meet at the station after school?',
 fr:'Salut ! On se retrouve à la gare après les cours ?',
 de:'Hallo! Treffen wir uns nach der Schule am Bahnhof?'
};
export const voicePreview=language=>previewTexts[language]||previewTexts.en;

export function preferredVoice(voices,language,localOnly=true){
 const expected=(speechLocale[language]||speechLocale.en).toLowerCase();
 const local=voices.filter(voice=>(!localOnly||voice.localService!==false)&&voice.lang.toLowerCase().split(/[-_]/)[0]===expected.split('-')[0]);
 const score=voice=>{
  const name=voice.name||'',exact=voice.lang.toLowerCase().replace('_','-')===expected;
  const rich=/\b(premium|enhanced|natural|neural|online|multilingual)\b/i.test(name);
  const poor=/\b(espeak|compact|eloquence|festival|flite|robot)\b/i.test(name);
  const familiar=/google|microsoft|apple/i.test(name);
  return Number(exact)*100+Number(rich)*30+Number(familiar)*10+Number(!!voice.default)*3-Number(poor)*20;
 };
 return local.slice().sort((a,b)=>score(b)-score(a)||String(a.name||'').localeCompare(b.name||''))[0]||null;
}

export function audioAction(speak,text,language,{label='Anhören',name=label,compact=false,style='text-button'}={}){
 const button=document.createElement('button');
 button.type='button';
 button.className=style+' speech-action'+(compact?' speech-compact':'');
 button.title=name;button.setAttribute('aria-label',name);
 const caption=document.createElement('span');
 caption.textContent=label;caption.className=compact?'speech-sr-only':'';
 button.append(uiIcon('audio'),caption);
 button.onclick=()=>speak(typeof text==='function'?text():text,language,button);
 return button;
}

export function createPronunciation({canUseAI,showError}){
 const status=document.getElementById('voiceplayback'),cache=new Map();
 const engine=globalThis.speechSynthesis;
 let badge=null;
 let request=null,audio=null,url='',button=null,label='',generation=0,quietUntil=0,deviceTimer;
 engine?.getVoices();

 function stop(){
  generation++;
  clearTimeout(deviceTimer);
  request?.abort();request=null;
  if(audio){audio.pause();audio.removeAttribute('src');audio=null;}
  if(url){URL.revokeObjectURL(url);url='';}
  if(androidApp)androidApp.stopSpeech();
  else engine?.cancel();
  if(button){
   button.classList.remove('speaking');
   button.querySelector('use')?.setAttribute('href','#i-audio');
   if(label)button.setAttribute('aria-label',label);else button.removeAttribute('aria-label');
   button.removeAttribute('aria-busy');
  }
  badge?.remove();badge=null;
  button=null;label='';
  status.hidden=true;status.textContent='';
 }
 function reset(){
  stop();cache.clear();quietUntil=0;
 }
 function showStatus(message){
  status.textContent=message;status.hidden=!message;
  if(!message){badge?.remove();badge=null;return;}
  if(button&&!badge){
   badge=document.createElement('small');badge.className='voice-source';button.append(badge);
  }
  if(badge)badge.textContent=message==='KI-Stimme'?'KI-Stimme':'KI lädt …';
 }
 function cached(key,blob){
  cache.delete(key);cache.set(key,blob);
  if(cache.size>36)cache.delete(cache.keys().next().value);
 }
 globalThis.addEventListener?.('nocapvocab-read-aloud',event=>{
  if(event.detail?.id!==generation)return;
  stop();
  if(event.detail.failed)showError('Die Gerätestimme konnte gerade nicht vorlesen.');
 });
 function playDevice(text,language,id){
  const locale=speechLocale[language]||speechLocale.en;
  button?.removeAttribute('aria-busy');
  showStatus('');
  if(androidApp){
   if(androidApp.speak(text,locale,id)){
    deviceTimer=setTimeout(()=>{if(generation===id)stop();},Math.min(36000,1200+text.length*90));
    return;
   }
   stop();showError('Für diese Sprache fehlt eine Gerätestimme. Unter „Stimme“ kannst du Stimmen installieren.');
   return;
  }
  if(!engine||!globalThis.SpeechSynthesisUtterance){stop();showError('Dieser Browser bietet gerade keine Vorlesestimme an.');return;}
  const utterance=new SpeechSynthesisUtterance(text),voices=engine.getVoices();
  const voice=preferredVoice(voices,language)||(globalThis.navigator?.onLine!==false?preferredVoice(voices,language,false):null);
  utterance.lang=locale;
  if(voice)utterance.voice=voice;
  else if(voices.length){stop();showError('Installiere für diese Sprache eine Stimme auf deinem Gerät.');return;}
  utterance.rate=.95;utterance.pitch=1;
  utterance.onend=()=>{if(generation===id)stop();};
  utterance.onerror=event=>{
   if(generation!==id)return;
   stop();
   if(!['canceled','interrupted'].includes(event.error))showError('Die Gerätestimme konnte gerade nicht vorlesen.');
  };
  engine.speak(utterance);
 }
 async function speak(value,language,trigger,deviceOnly=false){
  const text=String(value||'').trim();
  if(trigger&&trigger===button){stop();return;}
  stop();
  if(!text)return;
  button=trigger||null;
  label=button?.getAttribute('aria-label')||'';
  button?.classList.add('speaking');button?.querySelector('use')?.setAttribute('href','#i-stop');
  button?.setAttribute('aria-label','Vorlesen stoppen');
  const id=generation;
  const key=JSON.stringify([language,text]);
  let blob=cache.get(key);
  if(deviceOnly||!canUseAI()||text.length>500
   ||!blob&&(globalThis.navigator?.onLine===false||Date.now()<quietUntil)){
   playDevice(text,language,id);return;
  }
  try{
   if(!blob){
    button?.setAttribute('aria-busy','true');
    showStatus('KI-Stimme lädt …');
    request=new AbortController();
    const result=await apiFetch('/api/pronunciation',{
     method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({text,language}),signal:AbortSignal.any([request.signal,AbortSignal.timeout(6500)])
    });
    if([401,403,429,503].includes(result.status))quietUntil=Date.now()+120000;
    if(!result.ok||!result.headers.get('Content-Type')?.startsWith('audio/'))throw Error('No audio');
    blob=await result.blob();
   }
   if(id!==generation)return;
   cached(key,blob);
   request=null;
   url=URL.createObjectURL(blob);
   audio=new Audio(url);
   audio.onended=()=>{if(id===generation)stop();};
   
   await audio.play();
   if(id!==generation)return;
   showStatus('KI-Stimme');
   button?.removeAttribute('aria-busy');
  }catch{
   if(id!==generation)return;
   const previous=button;
   stop();
   button=previous;label=button?.getAttribute('aria-label')||'';
   button?.classList.add('speaking');button?.querySelector('use')?.setAttribute('href','#i-stop');button?.setAttribute('aria-label','Vorlesen stoppen');
   playDevice(text,language,generation);
  }
 }
 return {speak,stop,reset};
}
