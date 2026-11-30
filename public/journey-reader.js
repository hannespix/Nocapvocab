import {apiFetch} from './platform.js';
import {chaptersFor,cleanStoryEntry,fallbackChapter,storyStation} from './story-core.js';

const node=(tag,text,cls)=>{
 const element=document.createElement(tag);
 if(text!==undefined)element.textContent=text;
 if(cls)element.className=cls;
 return element;
};

function highlightedParagraph(text,entry){
 const paragraph=node('p');
 const byWord=new Map(entry.words.map(word=>[word.term.toLocaleLowerCase(entry.language),word]));
 const terms=[...byWord.keys()].sort((a,b)=>b.length-a.length).map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 const pattern=new RegExp('(^|[^\\p{L}])('+terms.join('|')+')(?=$|[^\\p{L}])','giu');
 let last=0;
 for(const match of text.matchAll(pattern)){
  const start=match.index+match[1].length;
  paragraph.append(document.createTextNode(text.slice(last,start)));
  const word=node('mark',match[2]);
  word.lang=entry.language;
  paragraph.append(word);
  last=start+match[2].length;
 }
 paragraph.append(document.createTextNode(text.slice(last)));
 return paragraph;
}

export function initJourneyReader({getDB,getUser,persist,speak}){
 const $=id=>document.getElementById(id);
 const reader=$('chapterreader'),book=$('journeychapters');
 const pending=new Set(),retryAfter=new Map();
 let context=null,openId='',openOwner='',showingFallback=false,draining=false;
 const owner=()=>getUser()?.id||'';
 const canGenerate=()=>!!owner()&&getUser()?.ai!==false&&navigator.onLine!==false;
 const get=id=>getDB().storyBook.find(entry=>entry.id===id);
 const chapters=entry=>chaptersFor(getDB().storyBook,entry.language,entry.testId);
 const cachedChapter=entry=>entry.chapter||fallbackChapter(entry);
 const previous=entry=>chapters(entry).filter(row=>row.step<entry.step).at(-1);

 function render(language,current){
  context={language,testId:current.testId||''};
  const entries=chaptersFor(getDB().storyBook,language,context.testId);
  const latest=entries.at(-1),history=$('chapterhistory');
  $('chapterpreview').textContent=latest?cachedChapter(latest).title:'Dein erstes Kapitel wartet an der nächsten Station.';
  $('chapteropen').hidden=!latest;
  $('chapteropen').onclick=()=>latest&&open(latest.id);
  history.hidden=entries.length<2;
  const old=$('olderchapters');
  old.replaceChildren(...entries.slice(0,-1).reverse().map(entry=>{
   const button=node('button',cachedChapter(entry).title,'text-button');
   button.type='button';button.onclick=()=>open(entry.id);return button;
  }));
  book.dataset.ready=latest?'true':'false';
 }
 function display(id,preferFallback=false){
  const entry=get(id);
  if(!entry)return;
  const prior=previous(entry);
  const chapter=entry.chapter||fallbackChapter(entry,prior&&cachedChapter(prior));
  const loading=pending.has(owner()+'|'+id)&&!entry.chapter&&!preferFallback;
  showingFallback=!loading&&!entry.chapter;
  $('chaptertitle').textContent=loading?'Dein Kapitel entsteht …':chapter.title;
  $('chapterplace').textContent=storyStation(entry.language,entry.step);
  const body=$('chapterbody'),footer=$('chapterend');
  body.replaceChildren();
  footer.replaceChildren();
  if(loading){
   body.append(node('p','Lumi packt noch die Hinweise ein.','hint'));
   const now=node('button','Sofort lesen','secondary');
   now.type='button';now.onclick=()=>display(id,true);
   body.append(now);
   return;
  }
  for(const paragraph of chapter.paragraphs)body.append(highlightedParagraph(paragraph,entry));
  footer.append(highlightedParagraph(chapter.ending,entry));
  const vocabulary=node('details',undefined,'chapter-words');
  vocabulary.append(node('summary','Vokabeln aus deiner Runde'));
  const list=node('ul');
  for(const word of entry.words){
   const item=node('li'),term=node('strong',word.term);
   term.lang=entry.language;
   item.append(term,document.createTextNode(' · '+word.meaning));
   const listen=node('button','Anhören','text-button');
   listen.type='button';listen.setAttribute('aria-label',word.term+' anhören');
   listen.onclick=()=>speak(word.term,entry.language);
   item.append(listen);list.append(item);
  }
  vocabulary.append(list);footer.append(vocabulary);
  if(entry.chapter)return;
  footer.append(node('p','Geschichte für unterwegs','hint'));
  if(canGenerate()){
   const retry=node('button','KI-Kapitel laden','text-button');
   retry.type='button';
   retry.onclick=()=>{
    showingFallback=false;retryAfter.delete(owner()+'|'+id);
    if(pending.has(owner()+'|'+id))display(id);
    else queue([id]);
   };
   footer.append(retry);
  }
 }
 function open(id){
  if(!get(id))return;
  openId=id;openOwner=owner();
  if(!reader.open)reader.showModal();
  display(id);
  queue([id]);
 }
 reader.addEventListener('close',()=>{openId='';openOwner='';showingFallback=false;});
 function reset(){
  if(reader.open)reader.close();
  openId='';openOwner='';context=null;showingFallback=false;queued.clear();
 }
 const queued=new Set();
 async function queue(ids){
  if(!canGenerate())return;
  for(const id of ids)queued.add(id);
  if(draining)return;
  draining=true;
  try{
   const uid=owner();
   while(queued.size&&uid===owner()&&canGenerate()){
    const id=queued.values().next().value;
    queued.delete(id);
    const entry=get(id),key=uid+'|'+id;
    if(!entry||entry.chapter||(retryAfter.get(key)||0)>Date.now())continue;
    pending.add(key);
    if(openOwner===uid&&openId===id&&!showingFallback)display(id);
    const prior=previous(entry);
    try{
     const request=timeout=>apiFetch('/api/journey-chapter',{
      method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
      body:JSON.stringify({...entry,previous:prior?cachedChapter(prior):null}),
      signal:AbortSignal.timeout(timeout),cache:'no-store'
     });
     const response=await request(35_000);
     if(response.status===202){
      await new Promise(resolve=>setTimeout(resolve,4000));
      if(uid!==owner()||!canGenerate())break;
      const retry=await request(12_000);
      if(!retry.ok||retry.status===202)throw Error();
      commit(await retry.json());
     }else{
      if(!response.ok)throw Error();
      commit(await response.json());
     }
    }catch{retryAfter.set(key,Date.now()+90_000);}
    finally{
     pending.delete(key);
     if(openOwner===uid&&openId===id&&reader.open){
      if(!showingFallback)display(id);
      else if(get(id)?.chapter){
       const button=node('button','Fertiges KI-Kapitel lesen','secondary');
       button.type='button';button.onclick=()=>display(id);
       $('chapterend').append(button);
      }
     }
     if(context&&uid===owner())render(context.language,context);
    }
    function commit(data){
     const live=get(id),built=live&&cleanStoryEntry({...live,...data});
     if(uid!==owner()||!live||live.chapter||!built?.chapter)return;
     live.chapter=built.chapter;
     live.words=built.words;
     persist();
    }
   }
  }finally{
   draining=false;
   if(queued.size){const remaining=[...queued];queued.clear();if(canGenerate())queue(remaining);}
  }
 }
 function showJourney(language,current){
  render(language,current);
  queue(chaptersFor(getDB().storyBook,language,current.testId||'').map(entry=>entry.id));
 }
 return {open,showJourney,queue,reset};
}
