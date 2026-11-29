(()=>{'use strict';
const $=id=>document.getElementById(id);let selectedPhoto=null,previewUrl=null,review=null,busy=false,auth=null;
const setStatus=(message,error=false)=>{const el=$('scanstatus');el.textContent=message;el.classList.toggle('scan-error',error);};
function updateSave(){if(review!==null)$('save').disabled=busy||!review.some(r=>r.check.checked&&r.en.value.trim()&&r.de.value.trim());else $('save').disabled=busy;}
function clearReview(){review=null;$('review').replaceChildren();$('reviewwrap').classList.add('hidden');$('manualentry').classList.remove('hidden');updateSave();}
window.vocabooImport={isBusy:()=>busy,hasReview:()=>review!==null,getPairs:()=>review.filter(r=>r.check.checked&&r.en.value.trim()&&r.de.value.trim()).map(r=>[r.en.value.trim(),r.de.value.trim()]),clearReview};
function renderReview(result){
 review=[];$('review').replaceChildren();$('reviewwrap').classList.remove('hidden');$('manualentry').classList.add('hidden');
 const warnings=result.warnings||[];$('scanwarnings').textContent=warnings.join(' ');$('scanwarnings').classList.toggle('hidden',!warnings.length);
 result.pairs.forEach((pair,i)=>{
  const row=document.createElement('article');row.className='review-row'+(pair.uncertain?' uncertain':'');
  const heading=document.createElement('label');heading.className='review-select';const check=document.createElement('input');check.type='checkbox';check.checked=!pair.uncertain&&!!pair.en&&!!pair.de;
  const title=document.createElement('span');title.textContent=pair.uncertain?'Bitte prüfen':'Übernehmen';heading.append(check,title);row.append(heading);
  const fields=document.createElement('div');fields.className='review-fields';
  const inputs=['en','de'].map(lang=>{const label=document.createElement('label');label.textContent=lang==='en'?($('language').value==='fr'?'Französisch / Verbformen':'Englisch / Verbformen'):'Deutsch';const input=document.createElement('input');input.value=pair[lang];input.maxLength=250;input.autocomplete='off';input.spellcheck=false;input.setAttribute('aria-label',(lang==='en'?($('language').value==='fr'?'Französisch':'Englisch'):'Deutsch')+' Wortpaar '+(i+1));input.addEventListener('input',updateSave);label.append(input);fields.append(label);return input;});
  row.append(fields);if(pair.note){const note=document.createElement('p');note.className='muted';note.textContent=pair.note;row.append(note);}check.onchange=updateSave;
  $('review').append(row);review.push({check,en:inputs[0],de:inputs[1]});
 });
 const uncertain=result.pairs.filter(p=>p.uncertain).length;
 $('reviewtitle').textContent=result.pairs.length+' Wortpaare prüfen';
 setStatus(result.pairs.length?`${result.pairs.length} Wortpaare erkannt.${uncertain?' '+uncertain+' unsichere Einträge sind zunächst abgewählt.':''} Bitte mit dem Foto vergleichen.`:'Keine verlässlichen Wortpaare erkannt. Fotografiere die Seite näher, gerade und gut beleuchtet.',!result.pairs.length);updateSave();
}
async function status(){
 try{const res=await fetch('/api/scan/status',{cache:'no-store'});if(!res.ok)throw Error();auth=await res.json();$('signinbox').classList.toggle('hidden',auth.authenticated);return auth;}
 catch{auth=null;return null;}
}
async function mayCapture(){
 if(busy)return false;const state=await status();
 if(!state){setStatus('Für die KI-Fotoerkennung brauchst du eine Internetverbindung. Manuell eingegebene Wörter kannst du weiterhin speichern.',true);return false;}
 if(!state.authenticated){setStatus('Bitte zuerst für die Fotoerkennung mit ChatGPT anmelden. Lernen und manuelle Eingabe funktionieren ohne Anmeldung.',true);$('signinlink').focus();return false;}
 if(!state.configured){setStatus('Die KI-Fotoerkennung wird noch eingerichtet. Bitte später erneut versuchen.',true);return false;}
 return true;
}
$('takephoto').onclick=async()=>{if(await mayCapture())$('camera').click();};$('pickphoto').onclick=async()=>{if(await mayCapture())$('photo').click();};
async function selectPhoto(e){
 const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;
 if(!file.type.startsWith('image/')){setStatus('Bitte eine Bilddatei auswählen.',true);return;}
 if(file.size>25*1024*1024){setStatus('Dieses Foto ist zu groß. Bitte wähle eine Datei unter 25 MB.',true);return;}
 if((review!==null||$('pairs').value.trim())&&!confirm('Die neue Fotoerkennung ersetzt die noch nicht gespeicherten Vorschläge. Fortfahren?'))return;
 selectedPhoto=file;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(file);$('preview').src=previewUrl;$('preview').classList.remove('hidden');$('scan').classList.remove('hidden');
 await scanPhoto();
}
$('photo').onchange=selectPhoto;$('camera').onchange=selectPhoto;
async function imageData(file){
 const img=new Image();const url=URL.createObjectURL(file);
 try{img.src=url;await img.decode();if(!img.naturalWidth||!img.naturalHeight)throw Error('Bitte ein JPG- oder PNG-Foto verwenden.');
 const scale=Math.min(1,2400/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
 let data=canvas.toDataURL('image/jpeg',.9);if(data.length>4_000_000)data=canvas.toDataURL('image/jpeg',.75);if(data.length>4_000_000)throw Error('Bitte einen kleineren Bildausschnitt fotografieren.');return data;
 }finally{URL.revokeObjectURL(url);}
}
async function scanPhoto(){
 if(busy)return;if(!selectedPhoto){setStatus('Bitte zuerst ein Foto aufnehmen oder auswählen.',true);return;}
 if(!await mayCapture())return;
 busy=true;$('language').disabled=true;for(const id of ['scan','takephoto','pickphoto'])$(id).disabled=true;updateSave();$('scan').textContent='Foto wird gelesen …';setStatus('Die KI liest Handschrift, Tabellenzeilen und Verbformen. Das kann einen Moment dauern.');
 try{
  const image=await imageData(selectedPhoto);const response=await fetch('/api/scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image,language:$('language').value}),signal:AbortSignal.timeout(75000)});
  const result=await response.json();if(!response.ok){if(response.status===401)$('signinbox').classList.remove('hidden');throw Error(result.message||'Die Fotoerkennung ist gerade nicht verfügbar.');}
  if(!Array.isArray(result.pairs))throw Error('Die Antwort konnte nicht gelesen werden. Bitte erneut versuchen.');renderReview(result);
 }catch(e){setStatus(e.name==='TimeoutError'?'Die Erkennung dauert zu lange. Bitte einen kleineren Abschnitt fotografieren.':e.message||'Die Verbindung ist unterbrochen. Bitte erneut versuchen.',true);}
 finally{busy=false;$('language').disabled=!!window.vocabooApp?.hasSession?.();for(const id of ['scan','takephoto','pickphoto'])$(id).disabled=false;$('scan').textContent='Foto erneut auslesen';updateSave();}
}
$('scan').classList.add('hidden');$('scan').onclick=scanPhoto;
$('editastext').onclick=()=>{const text=window.vocabooImport.getPairs().map(p=>p.join(' ; ')).join('\n');clearReview();$('pairs').value=text;window.vocabooApp?.setImportMode('text');$('pairs').focus();};
document.querySelector('[data-tab="import"]').addEventListener('click',status);
if(location.hash==='#import'){document.querySelector('[data-tab="import"]').click();}
})();
