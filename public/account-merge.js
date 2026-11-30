import {mergeStoryBook} from './story-core.js';
import {assessmentKey,migrateDatabase,sessionForLanguage} from './learning-core.js';

export const sameState=(left,right)=>JSON.stringify(left)===JSON.stringify(right);

function joinMembers(base=[],local=[],remote=[]) {
 const before=new Set(base),onDevice=new Set(local),inAccount=new Set(remote);
 return [...new Set([...remote,...local])].filter(value=>!before.has(value)||(onDevice.has(value)&&inAccount.has(value)));
}

function addCounters(base,local,remote){
 return Math.max(0,(local||0)+(remote||0)-(base||0));
}

function latestRecall(base,local,remote){
 if(sameState(local,base))return remote;
 if(sameState(remote,base))return local;
 if(!local||!remote)return local||remote;
 return local.at>remote.at?local:remote;
}

export async function mergeAccountState(base,local,remote,choose=async()=>false){
 async function pick(before,device,account,label,field){
  if(sameState(device,account)||base&&sameState(account,before))return device;
  if(base&&sameState(device,before))return account;
  if(!base&&(device==null||account==null))return device??account??null;
  return await choose({label,field,device,account})?device:account;
 }
 async function mergeRecord(before,device,account,collection){
  const label=device?.name||account?.name||device?.en||account?.en||'Import';
  if(!device||!account){
   if(!before)return device||account;
   return pick(before,device,account,label,'Eintrag');
  }
  if(sameState(device,account)||base&&sameState(account,before))return device;
  if(base&&sameState(device,before))return account;
  const entries=[];
  const keys=new Set([...Object.keys(device),...Object.keys(account)]);
  for(const key of [...keys].sort((a,b)=>Number(b==='profile')-Number(a==='profile'))){
   const a=before?.[key],l=device[key],r=account[key];
   let value;
   if(['wordIds','createdIds','linkedIds','recalledWordIds'].includes(key)){
    value=joinMembers(a,l,r);
   }else if(key==='aliases'){
    value={en:joinMembers(a?.en,l?.en,r?.en),de:joinMembers(a?.de,l?.de,r?.de)};
   }else if(collection==='words'&&['seen','mistakes'].includes(key)){
    value=base?addCounters(a,l,r):Math.max(l||0,r||0);
   }else if(collection==='words'&&key==='practice'){
    value=latestRecall(a,l,r);
   }else if(collection==='words'&&['recalled','travelDay','level','due','lastWrong','education'].includes(key)){
    if(key==='education')value=l&&r?(l.generatedAt>r.generatedAt?l:r):l||r;
    else if(key==='travelDay')value=l>r?l:r;
    else if(key==='recalled')value=l||r;
    else if(device.practice||account.practice){
     const latest=latestRecall(before?.practice,device.practice,account.practice);
     value=key==='lastWrong'?!!latest?.wrong:key==='due'?latest?.due||0:latest?.stage||0;
    }else value=key==='lastWrong'?l||r:Math.max(l||0,r||0);
   }else if(collection==='tests'&&key==='proof'){
    const ids=new Set([...Object.keys(l||{}),...Object.keys(r||{})]);
    const profile=entries.find(([field])=>field==='profile')?.[1] ??
     (sameState(account.profile,before?.profile)?device.profile:account.profile);
    const keyOfProfile=assessmentKey(profile);
    const lMatches=assessmentKey(device.profile)===keyOfProfile,rMatches=assessmentKey(account.profile)===keyOfProfile;
    value=Object.fromEntries([...ids].flatMap(id=>{
     const proof=latestRecall(assessmentKey(before?.profile)===keyOfProfile?a?.[id]:undefined,
      lMatches?l?.[id]:undefined,rMatches?r?.[id]:undefined);
     return proof?[[id,proof]]:[];
    }));
   }else if(key==='cardJob'){
    value=before?.cardJob&&(!l||!r)?undefined:l||r;
   }else value=await pick(a,l,r,label,key);
   if(value!==undefined)entries.push([key,value]);
  }
  const merged=Object.fromEntries(entries);
  if(collection==='words'){
   const matches=source=>merged.en===source.en&&merged.de===source.de&&merged.language===source.language;
   const only=matches(device)&&!matches(account)?device:matches(account)&&!matches(device)?account:null;
   if(only)for(const key of ['practice','recalled','due','level','lastWrong','education','travelDay']){
    if(only[key]===undefined)delete merged[key];else merged[key]=only[key];
   }
  }
  return merged;
 }
 async function mergeCollection(key){
  const byId=items=>new Map(items?.map(item=>[item.id,item]));
  const original=byId(base?.[key]),device=byId(local[key]),account=byId(remote[key]);
  const items=[];
  for(const id of new Set([...account.keys(),...device.keys()])){
   const item=await mergeRecord(original.get(id),device.get(id),account.get(id),key);
   if(item)items.push(item);
  }
  return items;
 }
 const words=await mergeCollection('words'),tests=await mergeCollection('tests'),imports=await mergeCollection('imports');
 if(words.length>10000||tests.length>100||imports.length>500)throw Error('Die zusammengeführten Daten überschreiten die Kapazität. Bitte auf einem Gerät unbenutzte Einträge entfernen.');
 const counters=(initial,a,b,keys)=>Object.fromEntries(keys.map(key=>[
  key,base?addCounters(initial?.[key],a?.[key],b?.[key]):Math.max(a?.[key]||0,b?.[key]||0)
 ]));
 const fields=(initial,a,b)=>Object.fromEntries(Object.keys({...b,...a}).map(key=>[
  key,base&&sameState(a?.[key],initial?.[key])?b?.[key]:a?.[key]??b?.[key]
 ]));
 const history=Object.fromEntries([...new Set([...Object.keys(remote.history),...Object.keys(local.history)])].map(day=>
  [day,counters(base?.history[day],local.history[day],remote.history[day],['total','correct'])]
 ));
 const settings=fields(base?.settings,local.settings,remote.settings);
 const sessionLanguage=settings.language==='fr'?'fr':'en';
 const sessions={};
 for(const language of ['en','fr']){
  sessions[language]=await pick(sessionForLanguage(base,language),sessionForLanguage(local,language),
   sessionForLanguage(remote,language),'Offene Runde '+(language==='fr'?'Französisch':'Englisch'),'Stand');
 }
 return migrateDatabase({
  ...remote,...counters(base,local,remote,['total','correct','stars']),streak:local.streak,
  words,tests,imports,history,storyBook:mergeStoryBook(remote.storyBook,local.storyBook),settings,
  preferences:fields(base?.preferences,local.preferences,remote.preferences),
  session:sessions[sessionLanguage],pausedSessions:sessions,
  recentRound:base&&sameState(local.recentRound,base.recentRound)?remote.recentRound:local.recentRound??remote.recentRound,
  journey:{avatar:fields(base?.journey,local.journey,remote.journey).avatar,
   distance:counters(base?.journey.distance,local.journey.distance,remote.journey.distance,['en','fr'])}
 });
}
