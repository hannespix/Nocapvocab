import {androidApp} from './platform.js';
import {buildVocabularyPdf,vocabularyDetails} from './vocabulary-pdf.js';

const defaults={
 list:{examples:false,explanations:false,origin:false,grammar:false},
 cards:{examples:true,explanations:true,origin:false,grammar:true}
};

export function initPrintExport(){
 const dialog=document.getElementById('printdialog');
 const form=document.getElementById('printform');
 const status=document.getElementById('printstatus');
 const count=document.getElementById('printcount');
 const cardOptions=document.getElementById('printcardoptions');
 const submit=document.getElementById('printsubmit');
 const download=document.getElementById('printdownload');
 const {format,front}=form.elements;
 const preferences=structuredClone(defaults);
 let source=null,previousFormat='list',objectUrl='',generation=0;

 function releaseDownload(){
  if(objectUrl)URL.revokeObjectURL(objectUrl);
  objectUrl='';
  download.removeAttribute('href');
  download.classList.add('hidden');
 }

 function update(){
  const options=preferences[format.value];
  for(const key of Object.keys(options))form.elements[key].checked=options[key];
  cardOptions.hidden=format.value!=='cards';
  if(!source)return;
  const available=source.words.filter(word=>vocabularyDetails(word,options).length).length;
  count.textContent=source.words.length+' '+(source.words.length===1?'Wort':'Wörter')+
   (Object.values(options).some(Boolean)?' · '+available+' mit den ausgewählten Zusatzinfos':'');
 }

 form.addEventListener('change',()=>{
  generation++;
  submit.disabled=false;
  for(const key of Object.keys(defaults.list))preferences[previousFormat][key]=form.elements[key].checked;
  previousFormat=format.value;
  status.textContent='';
  releaseDownload();
  update();
 });
 dialog.addEventListener('close',()=>{
  generation++;
  source=null;
  releaseDownload();
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!source||submit.disabled)return;
  const request=++generation;
  const input={...source,format:format.value,front:front.value,details:{...preferences[format.value]}};
  const slug=input.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,64)||'woerter';
  const filename='vocapybara-'+slug+(input.format==='cards'?'-karteikarten':'-wortliste')+'.pdf';
  submit.disabled=true;
  status.textContent='PDF wird erstellt …';
  releaseDownload();
  try{
   const pdfLib=await import('./vendor/pdf-lib.js');
   const bytes=await buildVocabularyPdf(input,pdfLib);
   if(request!==generation)return;
   const blob=new Blob([bytes],{type:'application/pdf'});
   if(androidApp?.saveVocabularyPdf){
    const encoded=await new Promise((resolve,reject)=>{
     const reader=new FileReader();
     reader.onload=()=>resolve(String(reader.result).split(',')[1]);
     reader.onerror=reject;
     reader.readAsDataURL(blob);
    });
    if(request!==generation)return;
    androidApp.saveVocabularyPdf(filename,encoded);
    status.textContent='Wähle aus, wo die PDF gespeichert werden soll.';
   }else{
    objectUrl=URL.createObjectURL(blob);
    download.href=objectUrl;
    download.download=filename;
    download.classList.remove('hidden');
    download.click();
    status.textContent='Die PDF ist fertig. Öffne sie zum Drucken.';
   }
  }catch{
   if(request===generation)status.textContent='Die PDF konnte nicht erstellt werden. Versuche es erneut.';
  }finally{
   if(request===generation)submit.disabled=false;
  }
 });

 function open({title,language,words}){
  if(!words.length)return;
  source={title,language,words};
  document.getElementById('printsource').textContent=title;
  front.options[0].textContent=language==='fr'?'Französisch':'Englisch';
  status.textContent='';
  submit.disabled=false;
  update();
  dialog.showModal();
 }
 return {open, close:()=>dialog.close()};
}
