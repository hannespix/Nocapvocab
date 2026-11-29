import {androidApp,connectAndroidWithCode,endAndroidSession} from './platform.js';

async function requestDevice(body){
 const response=await fetch('/api/android/code',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  signal:AbortSignal.timeout(12000)
 });
 const result=await response.json();
 if(!response.ok)throw Error(result.message||'Die Geräteverbindung ist gerade nicht erreichbar.');
 return result;
}

const node=(tag,text,className)=>{
 const element=document.createElement(tag);
 if(text)element.textContent=text;
 if(className)element.className=className;
 return element;
};

function button(text,className){
 const result=node('button',text,className);
 result.type='button';
 return result;
}

function deviceAction(control,status,action){
 return async ()=>{
  if(control.disabled)return;
  control.disabled=true;
  status.textContent='';
  try{await action();}
  catch(error){status.textContent=error.message||'Die Geräteverbindung ist gerade nicht erreichbar.';}
  finally{control.disabled=false;}
 };
}

export function renderDeviceOptions(container,{user,refresh,beforeDisconnect,disconnect,decide}){
 const panel=node('div','','device-account');
 const status=node('p','','hint');
 status.setAttribute('role','status');
 container.append(panel);
 if(androidApp&&!user){
  panel.append(node('p','Erstelle an deinem Gerät im NoCapVocab-Konto unter „App verbinden“ einen Code. Gib ihn hier ein.'));
  const form=node('form','','device-form');
  const label=node('label','Gerätecode');
  const input=node('input');
  input.id='devicecode';input.required=true;input.maxLength=20;
  input.autocapitalize='characters';input.autocomplete='one-time-code';input.spellcheck=false;
  label.htmlFor=input.id;
  const connect=button('Konto verbinden','primary');
  connect.type='submit';
  form.append(label,input,connect,status);
  panel.append(form);
  const claim=deviceAction(connect,status,async()=>{
   await connectAndroidWithCode(input.value);
   input.value='';
   await refresh();
  });
  form.onsubmit=event=>{event.preventDefault();claim();};
  return;
 }
 if(androidApp){
  const out=button('Gerät abmelden','text-button');
  out.onclick=deviceAction(out,status,async()=>{
   await beforeDisconnect();
   await endAndroidSession();
   disconnect();
  });
  panel.append(out,status);
  return;
 }
 const details=node('details');
 details.append(node('summary','App verbinden'));
 const label=node('label','Wer nutzt das Gerät?');
 const kind=node('select');
 kind.id='devicekind';label.htmlFor=kind.id;
 kind.append(new Option('Kindergerät · Lernkarten und Fortschritt','child'),new Option('Mein eigenes Gerät · mit KI','personal'));
 const create=button('Gerätecode erstellen','secondary');
 const output=node('output','','device-code');
 const help=node('p','Code in der APK eingeben. Er ist zehn Minuten gültig.','hint');
 output.hidden=true;help.hidden=true;
 output.setAttribute('aria-live','polite');
 create.onclick=deviceAction(create,status,async()=>{
  output.hidden=true;help.hidden=true;
  const result=await requestDevice({action:'issue',kind:kind.value});
  output.textContent=result.code;output.hidden=false;help.hidden=false;
 });
 const revoke=button('Alle APK-Geräte abmelden','text-button');
 revoke.onclick=deviceAction(revoke,status,async()=>{
  if(!await decide('APK-Geräte abmelden?','Verbinde jedes Gerät danach bei Bedarf mit einem neuen Code.','Geräte abmelden','Abbrechen'))return;
  await requestDevice({action:'disconnect-all'});
  output.hidden=true;help.hidden=true;
  status.textContent='Die APK-Geräte wurden abgemeldet.';
 });
 details.append(label,kind,create,output,help,revoke,status);
 panel.append(details);
}
