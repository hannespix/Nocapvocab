import {mergeStoryBook} from './story-core.js';
// Known orthographic equivalents, never general character replacement.
// References: Cambridge English Grammar Today, Spelling; Oxford University, Word usage and spelling.
const groups=[
 ['colour','color'],['colours','colors'],['coloured','colored'],['colouring','coloring'],['colourful','colorful'],
 ['neighbour','neighbor'],['neighbours','neighbors'],['neighbourhood','neighborhood'],['neighbourhoods','neighborhoods'],
 ['centre','center'],['centres','centers'],['centred','centered'],['theatre','theater'],['theatres','theaters'],
 ['favourite','favorite'],['favourites','favorites'],['favour','favor'],['favours','favors'],['favourable','favorable'],
 ['behaviour','behavior'],['behaviours','behaviors'],['humour','humor'],['honour','honor'],['honours','honors'],
 ['labour','labor'],['rumour','rumor'],['rumours','rumors'],['grey','gray'],
 ['organise','organize'],['organises','organizes'],['organised','organized'],['organising','organizing'],['organisation','organization'],['organisations','organizations'],
 ['realise','realize'],['realises','realizes'],['realised','realized'],['realising','realizing'],
 ['recognise','recognize'],['recognises','recognizes'],['recognised','recognized'],['recognising','recognizing'],
 ['apologise','apologize'],['apologised','apologized'],['apologising','apologizing'],
 ['analyse','analyze'],['analysed','analyzed'],['analysing','analyzing'],['criticise','criticize'],['criticised','criticized'],
 ['defence','defense'],['offence','offense'],['traveller','traveler'],['travellers','travelers'],['travelled','traveled'],['travelling','traveling'],
 ['cancelled','canceled'],['cancelling','canceling'],['labelled','labeled'],['labelling','labeling'],
 ['jewellery','jewelry'],['cosy','cozy'],['mould','mold'],['moustache','mustache'],['omelette','omelet'],
 ['programme','program'],['programmes','programs'],['aeroplane','airplane'],['aeroplanes','airplanes'],
 ['practise','practice'],['practises','practices'],['practised','practiced'],['practising','practicing'],
 ['licence','license'],['licences','licenses'],['litre','liter'],['litres','liters'],['metre','meter'],['metres','meters'],
 ['kilometre','kilometer'],['kilometres','kilometers'],['tyre','tire'],['tyres','tires'],
 ['learnt','learned'],['dreamt','dreamed'],['spelt','spelled'],['burnt','burned'],['smelt','smelled']
];
const equivalents=new Map(groups.flatMap(g=>g.map(w=>[w,g[0]])));
export const DAY = 86_400_000;
export const RECALL_PROFILE = {direction:'de', spelling:'strict', activity:'write'};
export function assessmentProfile(value) {
 return {
  direction:value?.direction==='en'&&value?.activity!=='forms'?'en':'de',
  spelling:value?.spelling==='practice'?'practice':'strict',
  activity:['dictate','forms'].includes(value?.activity)?value.activity:'write'
 };
}
export function assessmentKey(value) {
 const {direction,spelling,activity}=assessmentProfile(value);
 return [direction,spelling,activity].join(':');
}
export function verbForms(word) {
 const listed=word.en.split(/\s+[–—]\s+/).map(value=>value.trim());
 if(listed.length===3&&listed.every(Boolean))return listed;
 const education=word.education;
 if(word.language==='en'&&education?.verbType==='irregular'&&education.forms?.length===3)
  return education.forms.map(form=>form.text.trim()).filter(Boolean);
 return [];
}
const orthography=s=>String(s??'').normalize('NFC').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const dictationSpelling=s=>orthography(s).replace(/\s*[.!?…]+$/u,'').toLowerCase();
export const normalize=s=>String(s??'').normalize('NFKC').toLocaleLowerCase('en').replace(/[’‘]/g,"'").replace(/[.!?]/g,'').replace(/\s+/g,' ').trim();
const bare=(s,lang)=>normalize(s).replace(lang==='en'?/^to\s+/:lang==='de'?/^(?:der|die|das|ein|eine)\s+/:/$^/,'');
const canonical=(s,lang)=>lang==='en'?s.replace(/[a-z]+/g,t=>equivalents.get(t)||t):s;
export function answerVariants(expected,lang='en',aliases=[],strict=false){
 const values=[expected,...aliases].flatMap(s=>String(s||'').split(/\s*[;/|]\s*/)).filter(Boolean);
 // Comma-separated meanings are alternatives; comma-separated English verb forms are not guessed.
 if(lang==='de')values.push(...values.flatMap(s=>s.split(/\s*,\s*/)));
 return [...new Set(values.map(v=>strict?orthography(v):bare(v,lang)).filter(Boolean))];
}
export function judgeAnswer(value,expected,lang='en',aliases=[],options={}){
 if(options.forms){
  const answers=String(value??'').split(/\s*[,;/|–—]\s*/);
  const forms=verbForms({en:expected});
  if(answers.length!==3||forms.length!==3)return {correct:false,variant:false};
  const results=forms.map((form,index)=>judgeAnswer(answers[index],form,'en',[],{strict:options.strict,spoken:options.spoken}));
  const correct=results.every(result=>result.correct);
  return {correct,variant:correct&&results.some(result=>result.variant)};
 }
 const actual=options.strict?orthography(value):bare(value,lang);
 const targets=answerVariants(expected,lang,aliases,options.strict);if(!actual)return {correct:false,variant:false};
 if(targets.includes(actual))return {correct:true,variant:false};
 if(options.strict&&options.spoken){
  const dictated=dictationSpelling(actual);
  if(dictated&&targets.some(target=>dictationSpelling(target)===dictated))return {correct:true,variant:true};
 }
 if(!options.strict&&lang==='en'&&targets.some(t=>canonical(t,lang)===canonical(actual,lang)))return {correct:true,variant:true};
 return {correct:false,variant:false};
}
export const primaryEnglish=text=>String(text).split(/\s+[–—]\s+/)[0].trim();
export const isDifficult=w=>!!w.lastWrong||((w.mistakes||0)>0&&(w.level||0)<2);
export const isDue=(w,now=Date.now())=>!w.recalled||!w.due||w.due<=now;
export const isRecallMode=mode=>mode==='type'||mode==='speak';
export function answerIssue(value,expected,language,aliases=[],options={}) {
 if(options.forms)return 'Schreib alle drei Formen in der Reihenfolge auf der Karte.';
 const spelling=options.spoken?dictationSpelling:orthography;
 const actual=spelling(value),wanted=spelling(expected);
 const formatless=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 if(actual!==wanted&&actual.toLowerCase()===wanted.toLowerCase())
  return 'Achte auf die Groß- und Kleinschreibung.';
 if(language==='fr'&&actual!==wanted&&formatless(actual)===formatless(wanted))
  return 'Schau dir die Akzente in der Lösung an.';
 if(options.strict){
  const relaxed=judgeAnswer(value,expected,language,aliases);
  if(relaxed.variant)return 'Diese Schreibvariante gibt es auch. In diesem Test wird '+orthography(expected)+' erwartet.';
  if(relaxed.correct)return 'Achte auf die vollständige Schreibweise in der Lösung.';
 }
 return '';
}
export function advanceRecall(previous,correct,now) {
 if(!correct)return {stage:previous?.stage||0,at:now,due:0,wrong:true};
 if(!previous?.stage)return {stage:1,at:now,due:now+DAY,wrong:false};
 if(previous.wrong){
  return {...previous,at:now,due:now+DAY,wrong:false};
 }
 if(now<previous.due)return previous;
 const stage=Math.min(4,previous.stage+1);
 return {stage,at:now,due:now+[0,1,3,7,14][stage]*DAY,wrong:false};
}
function cleanRecall(value) {
 if(!value||typeof value!=='object')return null;
 const stage=count(value.stage,4);
 return {stage,at:count(value.at,1e14),due:count(value.due,1e14),wrong:value.wrong===true};
}
export function testProgress(test,now=Date.now()) {
 const words=test.wordIds;
 const progress={practiced:0,recalled:0,spaced:0,due:0,new:0,legacy:0};
 const old=new Set(test.recalledWordIds||[]);
 for(const id of words){
  const proof=test.proof?.[id];
  if(proof||old.has(id))progress.practiced++;
  if(proof?.stage)progress.recalled++;
  if(proof?.stage>=2&&!proof.wrong)progress.spaced++;
  if(proof?.wrong||proof?.stage&&proof.due<=now)progress.due++;
  else if(!proof?.stage)progress.new++;
  if(old.has(id)&&!proof?.stage)progress.legacy++;
 }
 return progress;
}
export function dailySelection(words,size,test,now=Date.now(),focus='due') {
 const progress=word=>test?test.proof?.[word.id]:word.practice;
 const due=words.filter(word=>{const p=progress(word);return p?.wrong||p?.stage&&p.due<=now;});
 due.sort((a,b)=>Number(!!progress(b).wrong)-Number(!!progress(a).wrong)||progress(a).due-progress(b).due);
 const fresh=words.filter(word=>!progress(word)?.stage&&!progress(word)?.wrong).sort((a,b)=>a.seen-b.seen);
 const reserve=fresh.length?Math.max(1,Math.round(size*.4)):0;
 const repeat=due.slice(0,Math.max(size-reserve,size-fresh.length));
 const added=fresh.slice(0,size-repeat.length);
 const picked=[...repeat,...added];
 if(focus==='all'&&picked.length<size){
  const selected=new Set(picked.map(word=>word.id));
  picked.push(...words.filter(word=>!selected.has(word.id)).slice(0,size-picked.length));
 }
 return {words:picked,repeat:repeat.length,fresh:added.length};
}

export function filterWords(words,{lesson='',focus='due',topic='',language=''}={},now=Date.now()){
 return words.filter(w=>(!language||(w.language||'en')===language)&&(!lesson||w.lesson===lesson)&&(!topic||w.topic===topic)&&(focus==='all'||focus==='due'&&isDue(w,now)||focus==='difficult'&&isDifficult(w)||focus==='new'&&!(w.seen||w.level)));
}
export function learningPool(db,settings=db.settings,now=Date.now()){
 if(settings.target==='test'){const test=db.tests.find(t=>t.id===settings.testId);if(!test)return [];const ids=new Set(test.wordIds);return filterWords(db.words.filter(w=>ids.has(w.id)),{...settings,lesson:''},now);}
 return filterWords(db.words,settings,now);
}
export function usesMastery(settings){return settings.target==='test'&&settings.testPractice==='mastery';}
export function masteryPool(db,settings=db.settings){
 return learningPool(db,{...settings,topic:'',focus:'all'});
}
export function newMastery(items){
 return {pending:items.map((_,index)=>index),reviews:{},attempts:0,mistakes:0};
}
export function roundAnswer(session){return session.results[session.mastery?0:session.index];}
export function isMasteryConfirmation(session){
 return session.mastery.reviews[session.index]?.confirm===true;
}
export function masteredCount(session){
 return session.items.length-session.mastery.pending.length+
  Number(roundAnswer(session)?.correct===true&&isMasteryConfirmation(session));
}
export function advanceMastery(session,random=Math.random){
 const result=roundAnswer(session);
 if(!result)return false;
 const mastery=session.mastery;
 const {pending,reviews,attempts}=mastery;
 const current=pending.shift();
 const completed=result.correct&&isMasteryConfirmation(session);
 if(!result.correct)mastery.mistakes++;
 delete session.items[current].choices;
 delete reviews[current];
 session.results.length=0;
 if(!completed){
  const occupied=new Set(Object.values(reviews).map(review=>review.at));
  // The next question is attempt + 1. Leave two or three questions between reviews.
  const sooner=attempts+3,later=attempts+4;
  let at=random()<.5?sooner:later;
  if(occupied.has(at))at=at===sooner?later:sooner;
  reviews[current]={at,confirm:result.correct};
  pending.push(current);
 }
 if(!pending.length)return false;
 const scheduled=Object.keys(reviews).map(Number).sort((a,b)=>reviews[a].at-reviews[b].at);
 const earliest=scheduled[0];
 // Fill the gap with new cards. When only reviews remain, use the earliest other card.
 const next=reviews[earliest]?.at<=attempts+1?earliest:
  (pending.find(index=>!reviews[index])??scheduled.find(index=>index!==current)??earliest);
 pending.splice(pending.indexOf(next),1);
 pending.unshift(next);
 session.index=next;
 return true;
}
export function roundWords(words,settings,now=Date.now(),random=Math.random){
 const pool=filterWords(words,settings,now).map(w=>({w,r:random()})).sort((a,b)=>(a.w.due||0)-(b.w.due||0)||a.r-b.r).map(x=>x.w);
 const groups=[pool.filter(isDifficult),pool.filter(w=>!isDifficult(w)&&(w.seen||w.level)),pool.filter(w=>!isDifficult(w)&&!(w.seen||w.level))];
 const result=[],pattern=[0,1,2,0,1,2,1,0,2,1];let cursor=0;
 while(result.length<Math.min(settings.size||10,pool.length)){const preferred=pattern[cursor++%pattern.length];const bucket=groups[preferred].length?groups[preferred]:groups.find(g=>g.length);if(!bucket)break;result.push(bucket.shift());}return result;
}
export function wordSimilarity(a,b){a=normalize(a).slice(0,80);b=normalize(b).slice(0,80);if(!a||!b)return 0;const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const old=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=old;}}return 1-row[b.length]/Math.max(a.length,b.length);}
export function choiceAnswers(word,words,to,aliases=[],random=Math.random){const answerLang=to==='en'?(word.language||'en'):'de';const value=w=>to==='en'?primaryEnglish(w.en):w.de;const expected=value(word),choices=[expected];const ranked=words.filter(w=>w.id!==word.id&&(w.language||'en')===(word.language||'en')).sort((a,b)=>Number(b.topic===word.topic&&!!word.topic)-Number(a.topic===word.topic&&!!word.topic)||Number(b.lesson===word.lesson)-Number(a.lesson===word.lesson)).slice(0,500).map(w=>({w,score:0,r:random()}));
 for(const row of ranked)row.score=wordSimilarity(value(row.w),expected)+(word.topic&&row.w.topic===word.topic?0.6:0)+(row.w.lesson===word.lesson?0.15:0);
 ranked.sort((a,b)=>b.score-a.score||a.r-b.r);
 for(const {w} of ranked){const candidate=value(w);if(choices.length===4)break;if(!choices.some(v=>judgeAnswer(candidate,v,answerLang).correct)&&!judgeAnswer(candidate,expected,answerLang,aliases).correct)choices.push(candidate);}return choices.map(v=>({v,r:random()})).sort((a,b)=>a.r-b.r).map(x=>x.v);
}
export function localDay(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');}
export function learningStreak(history,today=new Date()){
 let d=new Date(today);d.setHours(12,0,0,0);if(!(history[localDay(d)]?.total)){d.setDate(d.getDate()-1);}let count=0;
 while(history[localDay(d)]?.total){count++;d.setDate(d.getDate()-1);}return count;
}
const SAMPLE=[['apple','Apfel'],['beautiful','schön'],['to discover','entdecken'],['exciting','spannend'],['neighbour','Nachbar'],['dangerous','gefährlich'],['journey','Reise'],['to borrow','ausleihen'],['environment','Umwelt'],['to explain','erklären'],['surprised','überrascht'],['usually','normalerweise'],['although','obwohl'],['to decide','entscheiden'],['important','wichtig'],['adventure','Abenteuer'],['to improve','verbessern'],['different','verschieden'],['to remember','sich erinnern'],['to practise','üben']];
const uid=()=>crypto.randomUUID();
const usableId=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value)&&value!=='__proto__'&&value!=='constructor'&&value!=='prototype';
export function newWord(en,de,lesson='Meine Vokabeln',language='en'){return {id:uid(),language:language==='fr'?'fr':'en',travelDay:'',en:en.trim(),de:de.trim(),lesson:lesson.trim()||'Meine Vokabeln',topic:'',level:0,due:0,seen:0,mistakes:0,lastWrong:false,aliases:{en:[],de:[]}};}
export function newDatabase(){return {recallVersion:1,assessmentVersion:1,storyVersion:1,storyBook:[],words:SAMPLE.map(([en,de])=>newWord(en,de,'Starter')),stars:0,streak:0,total:0,correct:0,history:{},imports:[],journey:{avatar:'capybara',distance:{en:0,fr:0}},tests:[],preferences:{motion:true,haptics:true,sound:false,quiet:false,explanations:true,sayings:true,rewardSayings:true},settings:{language:'en',target:'everyday',testId:'',testPractice:'mastery',topic:'',lesson:'',focus:'due',size:10,mode:'choice',direction:'de'},session:null,pausedSessions:{}};}
export function sessionForLanguage(db,language){
 if(db?.session&&(db.session.language||db.settings?.language||'en')===language)return db.session;
 return db?.pausedSessions?.[language]??null;
}
export function openSessions(db){
 return ['en','fr'].map(language=>sessionForLanguage(db,language)).filter(Boolean);
}
export function switchLearningLanguage(db,language){
 const previous=db.settings.language;
 if(previous===language||!['en','fr'].includes(language))return;
 const session=sessionForLanguage(db,language);
 db.pausedSessions=db.session?{[previous]:db.session}:{};
 db.session=session;
 const tests=db.tests.filter(test=>test.language===language);
 const test=tests.find(test=>test.id===session?.testId);
 Object.assign(db.settings,{language,target:test?'test':'everyday',testId:test?.id||tests[0]?.id||'',
  lesson:session?.lesson&&db.words.some(word=>word.language===language&&word.lesson===session.lesson)?session.lesson:'',
  focus:'due',topic:'',
  ...(session?{mode:session.mode,testPractice:session.mastery?'mastery':'round'}:{}),
  ...(test?{direction:assessmentProfile(session.assessment||test.profile).direction}:{})});
}
const count=(v,max=1e9)=>Number.isFinite(v)&&v>=0?Math.min(max,Math.floor(v)):0;
function cleanSessionChallenge(c){if(!c||typeof c.id!=='string'||!Number.isInteger(c.correct)||c.correct<0||c.correct>20)return null;return {id:c.id.slice(0,32),nickname:typeof c.nickname==='string'?c.nickname.slice(0,40):'Lernbuddy',correct:c.correct,title:typeof c.title==='string'?c.title.slice(0,100):'Challenge'};}
export function migrateDatabase(input){
 if(!input||!Array.isArray(input.words)||input.words.length>10000||!input.words.every(w=>w&&typeof w.en==='string'&&typeof w.de==='string'&&w.en.trim()&&w.de.trim()))throw Error('Keine gültige Vokabel-Sicherung.');
 const base=newDatabase(),ids=new Set();
 for(const key of Object.keys(base.preferences)){
  const value=input.preferences?.[key];
  if(typeof value==='boolean')base.preferences[key]=value;
 }
 const words=input.words.map(w=>{const id=usableId(w.id)&&!ids.has(w.id)?w.id:uid();ids.add(id);return {id,...(cleanRecall(w.practice)?{practice:cleanRecall(w.practice)}:{}),...(w.recalled===true?{recalled:true}:{}),...(typeof w.context==='string'&&w.context.trim()?{context:w.context.trim().slice(0,300)}:{}),education:cleanEducation(w.education),language:w.language==='fr'?'fr':'en',travelDay:typeof w.travelDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(w.travelDay)?w.travelDay:'',topic:typeof w.topic==='string'?w.topic.trim().slice(0,100):'',en:w.en.slice(0,500),de:w.de.slice(0,500),lesson:typeof w.lesson==='string'&&w.lesson.trim()?w.lesson.slice(0,100):'Meine Vokabeln',level:count(w.level,5),due:count(w.due,1e14),seen:count(w.seen??w.level),mistakes:count(w.mistakes),lastWrong:!!w.lastWrong,aliases:{en:Array.isArray(w.aliases?.en)?w.aliases.en.filter(x=>typeof x==='string').slice(0,20):[],de:Array.isArray(w.aliases?.de)?w.aliases.de.filter(x=>typeof x==='string').slice(0,20):[]}};});
 const settings={...base.settings};for(const key of Object.keys(settings)){if(input.settings?.[key]!==undefined)settings[key]=input.settings[key];}if(!['en','fr'].includes(settings.language))settings.language='en';if(!['due','all','difficult','new'].includes(settings.focus))settings.focus='due';if(!['choice','type','speak','cards'].includes(settings.mode))settings.mode='choice';if(!['random','en','de'].includes(settings.direction))settings.direction='random';if(![5,10,20].includes(settings.size))settings.size=10;if(!words.some(w=>w.lesson===settings.lesson))settings.lesson='';
 const testIds=new Set();const tests=(Array.isArray(input.tests)?input.tests:[]).slice(0,100).filter(t=>t&&typeof t.name==='string'&&t.name.trim()&&Array.isArray(t.wordIds)).map(t=>{const id=usableId(t.id)&&!testIds.has(t.id)?t.id:uid();testIds.add(id);const wordIds=[...new Set(t.wordIds.filter(id=>ids.has(id)))];const members=new Set(wordIds);const recalledWordIds=Array.isArray(t.recalledWordIds)?[...new Set(t.recalledWordIds.filter(id=>members.has(id)))]:[];const profile=assessmentProfile(t.profile);
 const proof=Object.fromEntries(wordIds.flatMap(id=>{const value=cleanRecall(t.proof?.[id]);return value?[[id,value]]:[];}));
 return {id,...(t.profile||Object.keys(proof).length?{profile,proof}:{}),sourceShareId:typeof t.sourceShareId==='string'&&/^[a-f0-9]{32}$/.test(t.sourceShareId)?t.sourceShareId:'',language:t.language==='fr'?'fr':'en',name:t.name.trim().slice(0,100),date:typeof t.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t.date)?t.date:'',wordIds,...(recalledWordIds.length?{recalledWordIds}:{})};});if(!['everyday','test'].includes(settings.target))settings.target='everyday';if(!tests.some(t=>t.id===settings.testId&&t.language===settings.language))settings.testId=tests.find(t=>t.language===settings.language)?.id||'';
 if(typeof settings.topic!=='string')settings.topic='';
 if(!['mastery','round'].includes(settings.testPractice))settings.testPractice='mastery';
 const imports=[];
 const importIds=new Set();
 const byLanguage={en:new Set(words.filter(w=>w.language==='en').map(w=>w.id)),fr:new Set(words.filter(w=>w.language==='fr').map(w=>w.id))};
 for(const entry of (Array.isArray(input.imports)?input.imports:[]).slice(0,500)){
  if(!entry||typeof entry.id!=='string'||!entry.id||entry.id.length>100||importIds.has(entry.id)||typeof entry.name!=='string'||!entry.name.trim()||!Array.isArray(entry.wordIds))continue;
  importIds.add(entry.id);
  const language=entry.language==='fr'?'fr':'en';
  const wordIds=[...new Set(entry.wordIds.filter(id=>byLanguage[language].has(id)))];
  const wordIdSet=new Set(wordIds);
  const readIds=value=>Array.isArray(value)?[...new Set(value.filter(id=>wordIdSet.has(id)))]:[];
  const testId=tests.some(t=>t.id===entry.testId&&t.language===language)?entry.testId:'';
  imports.push({id:entry.id,language,name:entry.name.trim().slice(0,120),source:['photo','file','text','book'].includes(entry.source)?entry.source:'text',date:count(entry.date,1e14),wordIds,createdIds:readIds(entry.createdIds),linkedIds:testId?readIds(entry.linkedIds):[],testId,createdTest:!!testId&&entry.createdTest===true,...(entry.cardJob===true?{cardJob:true}:{})});
 }
 const history={};for(const [day,h] of Object.entries(input.history||{})){if(/^\d{4}-\d{2}-\d{2}$/.test(day)&&h&&typeof h==='object')history[day]={total:count(h.total),correct:Math.min(count(h.correct),count(h.total))};}
 const readSession=s=>{
  if(!s||!Array.isArray(s.items)||!s.items.length||!Array.isArray(s.results))return null;
  const {items,results}=s;
  if(items.length>(s.mastery?words.length:20)||!items.every(i=>i&&ids.has(i.id)&&['en','de'].includes(i.from)))return null;
  let index=Math.min(count(s.index),results.length,items.length-1),mastery=null;
  if(s.mastery){
   const {pending,attempts,reviews}=s.mastery;
   if(s.challenge||!s.testId||new Set(items.map(i=>i.id)).size!==items.length||
      !Array.isArray(pending)||!pending.length||pending.length>items.length||new Set(pending).size!==pending.length||
      !pending.every(i=>Number.isInteger(i)&&i>=0&&i<items.length))return null;
   index=pending[0];
   if(results.length>1||!results.every(r=>r?.id===items[index].id&&typeof r.correct==='boolean'))return null;
   const answered=Math.max(count(attempts),items.length-pending.length+results.length);
   const due=Object.fromEntries(pending.flatMap(i=>{
    const entry=reviews?.[i];
    return Number.isInteger(entry?.at)&&entry.at>0&&entry.at<=answered+4
     ?[[i,{at:entry.at,confirm:entry.confirm===true}]]:[];
   }));
   const mistakes=reviews?count(s.mastery.mistakes,answered):
    answered-(items.length-pending.length+results.length);
   mastery={pending,reviews:due,attempts:answered,mistakes};
  }else if(results.length>items.length||!results.every((r,i)=>r?.id===items[i].id&&typeof r.correct==='boolean'))return null;
  return {...(Array.isArray(s.storyIds)?{storyIds:s.storyIds.filter(id=>typeof id==='string'&&id.length<=135).slice(-15)}:{}),...(s.assessment?{assessment:assessmentProfile(s.assessment)}:{}),language:s.language==='fr'?'fr':(words.find(w=>w.id===items[0].id)?.language||'en'),journeyStart:count(s.journeyStart),challenge:cleanSessionChallenge(s.challenge),testId:typeof s.testId==='string'?s.testId:'',testName:typeof s.testName==='string'?s.testName.slice(0,100):'',items,results,index,lesson:typeof s.lesson==='string'?s.lesson:'',mode:['choice','type','speak','cards'].includes(s.mode)?s.mode:'choice',stars:count(s.stars),...(mastery?{mastery}:{})};
 };
 const active=readSession(input.session),recent=readSession(input.recentRound);
 const recentRound=recent&&!recent.mastery&&recent.results.length===recent.items.length?recent:null;
 if(active&&!input.pausedSessions)settings.language=active.language;
 const sessions={};
 for(const language of ['en','fr']){
  const paused=readSession(input.pausedSessions?.[language]);
  if(paused?.language===language)sessions[language]=paused;
 }
 if(active)sessions[active.language]=active;
 const session=sessions[settings.language]??null;
 delete sessions[settings.language];
 if(!tests.some(test=>test.id===settings.testId&&test.language===settings.language)){
  settings.testId=tests.find(test=>test.language===settings.language)?.id||'';
 }
 if(!words.some(word=>word.language===settings.language&&word.lesson===settings.lesson))settings.lesson='';
 return {...base,words,storyBook:mergeStoryBook(input.storyBook),journey:{avatar:['owl','fox','bot'].includes(input.journey?.avatar)?input.journey.avatar:base.journey.avatar,distance:{en:count(input.journey?.distance?.en),fr:count(input.journey?.distance?.fr)}},stars:count(input.stars),streak:count(input.streak),total:count(input.total),correct:Math.min(count(input.correct),count(input.total)),history,tests,imports,recentRound,settings,session,pausedSessions:sessions};
}
export function recordAnswer(db,word,correct,now=Date.now(),mode=db.session?.mode||db.settings.mode,testId=db.session?.testId??'',attempt=null){
 db.total++;let stars=0;
 if(correct){db.correct++;db.streak++;stars=10+(db.streak%5===0?20:0);db.stars+=stars;}
 else db.streak=0;
 const test=testId?db.tests.find(entry=>entry.id===testId&&entry.language===(word.language||'en')):null;
 const activeTest=test?.wordIds.includes(word.id)?test:null;
 if(activeTest&&attempt){
  const profile=assessmentProfile(activeTest.profile);
  activeTest.proof??={};
  activeTest.profile=profile;
  const relevant=attempt.scoped!==false&&attempt.from===profile.direction&&assessmentKey(attempt.profile)===assessmentKey(profile)
   &&mode===(profile.activity==='dictate'?'speak':'type');
  if(relevant){
   activeTest.proof[word.id]=advanceRecall(activeTest.proof[word.id],correct,now);
  }else if(!activeTest.proof[word.id]){
   activeTest.proof[word.id]={stage:0,at:0,due:0,wrong:false};
  }
 }
 if(isRecallMode(mode)){
  const schedulesWord=!(attempt&&(attempt.from!=='de'||attempt.profile?.activity==='forms'||mode==='speak'));
  if(schedulesWord)word.lastWrong=!correct;
  if(correct){
   if(schedulesWord)awardJourney(db,word,true,now);
   if(activeTest&&!attempt){
    const verified=activeTest.recalledWordIds??=[];
    if(!verified.includes(word.id))verified.push(word.id);
   }
   if(schedulesWord){
    const priorRecall=word.recalled;
    word.recalled=true;
    if(attempt){
     word.practice=advanceRecall(word.practice,true,now);
     word.level=word.practice.stage;
     word.due=word.practice.due;
    }else{
     word.level=Math.min(5,(priorRecall?word.level:0)+1);
     word.due=now+[0,60000,3600000,86400000,259200000,604800000][word.level];
    }
   }
  }else if(schedulesWord){
   word.mistakes=(word.mistakes||0)+1;
   if(attempt){word.practice=advanceRecall(word.practice,false,now);word.level=word.practice.stage;}
   else word.level=Math.max(0,word.level-1);
   word.due=0;
  }
 }
 word.seen=(word.seen||0)+1;
 const day=localDay(new Date(now));const h=db.history[day]||(db.history[day]={total:0,correct:0});h.total++;if(correct)h.correct++;
 return stars;
}
export function parsePairs(text){
 const pairs=[],invalid=[];for(const [i,line] of text.split(/\r?\n/).entries()){
  if(!line.trim())continue;let p=line.split(/\s*[;|\t]\s*/).map(x=>x.trim());
  if(p.length<2)p=line.split(/\s{2,}|\s+[–—]\s+/).map(x=>x.trim());
  if(p.length>=2&&/^(english|englisch|français|french|französisch)$/i.test(p[0])&&/^(german|deutsch)$/i.test(p[p.length-1]))continue;
  if(p.length>=2&&p.every(Boolean)){pairs.push(p.length===4&&line.includes('\t')?[p.slice(0,3).join(' – '),p[3]]:[p[0],p.slice(1).join(', ')]);}else invalid.push(i+1);
 }return {pairs,invalid};
}
export function addPairs(db,pairs,lesson,language=db.settings?.language||'en'){let added=0,duplicates=0;const ids=[];for(const [en,de]of pairs){if(db.words.some(w=>normalize(w.en)===normalize(en)&&normalize(w.de)===normalize(de)&&w.lesson===lesson&&(w.language||'en')===language)){duplicates++;const existing=db.words.find(w=>normalize(w.en)===normalize(en)&&normalize(w.de)===normalize(de)&&w.lesson===lesson&&(w.language||'en')===language);ids.push(existing.id);continue;}const w=newWord(en,de,lesson,language);db.words.push(w);ids.push(w.id);added++;}return {added,duplicates,ids};}

// Journey progress is local learning feedback, not a verified competitive score.
export const RANKS=[{at:0,name:'Rookie'},{at:15,name:'Scout'},{at:40,name:'Explorer'},{at:90,name:'Trailblazer'},{at:180,name:'Voyager'},{at:350,name:'Legend'}];
export function testRecallCount(test){
 const members=new Set(test.wordIds);
 if(test.profile||test.proof)return testProgress(test).recalled;
 return (test.recalledWordIds||[]).reduce((total,id)=>total+Number(members.has(id)),0);
}
export function clearWordRecall(db,word){
 delete word.recalled;
 delete word.practice;
 word.travelDay='';
 word.level=0;
 word.due=0;
 for(const test of db.tests){
  if(test.proof)delete test.proof[word.id];
  if(test.recalledWordIds?.includes(word.id))test.recalledWordIds=test.recalledWordIds.filter(id=>id!==word.id);
 }
}
export function journeyStatus(db,language=db.session?.language||db.settings.language,
 testId=db.session?.testId??(db.settings.target==='test'?db.settings.testId:'')){
 const test=testId&&db.tests.find(entry=>entry.id===testId&&entry.language===language);
 if(test){
  const goal=test.wordIds.length,distance=testRecallCount(test);
  const position=goal?distance/goal*100:0;
  const stops=Array.from({length:5},(_,index)=>Math.ceil(goal*(index+1)/5));
  const stations=goal?stops.filter(step=>step<=distance).length:0;
  return {testId,testName:test.name,profile:assessmentProfile(test.profile),progress:testProgress(test),goal,distance,position,stations,tour:1,stops,
   rank:RANKS[stations].name,next:goal?RANKS[stations+1]:null,
   nextRemaining:goal&&stations<stops.length?stops[stations]-distance:0};
 }
 const distance=db.journey?.distance?.[language]||0,total=(db.journey?.distance?.en||0)+(db.journey?.distance?.fr||0);
 const rank=[...RANKS].reverse().find(r=>total>=r.at)||RANKS[0],next=RANKS.find(r=>r.at>total);
 return {distance,total,rank:rank.name,next,nextRemaining:next?next.at-total:0,tour:Math.floor(distance/100)+1,position:distance%100,stations:Math.floor(distance/20)};
}
export function awardJourney(db,word,correct,now=Date.now()){
 if(!correct)return 0;const day=localDay(new Date(now)),language=word.language||'en';
 const matches=db.words.filter(w=>(w.language||'en')===language&&normalize(w.en)===normalize(word.en)&&normalize(w.de)===normalize(word.de));
 if(matches.some(w=>w.recalled&&w.travelDay>=day))return 0;
 const steps=word.recalled&&word.due>0&&word.due<=now?2:1;
 for(const w of matches)w.travelDay=day;
 db.journey||={avatar:'capybara',distance:{en:0,fr:0}};db.journey.distance[language]=(db.journey.distance[language]||0)+steps;return steps;
}
export function cleanEducation(value){
 if(!value||typeof value!=='object'||typeof value.explanation!=='string'||!value.explanation.trim()||typeof value.example!=='string'||typeof value.exampleDe!=='string')return null;
 const text=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';
 return {version:[2,3].includes(value.version)?value.version:1,verbType:['regular','irregular','none'].includes(value.verbType)?value.verbType:'unknown',explanationLanguage:['en','fr'].includes(value.explanationLanguage)?value.explanationLanguage:'de',...(value.explanationLanguage==='fr'&&value.explanationLocale==='fr-FR'?{explanationLocale:'fr-FR'}:{}),explanationDe:text(value.explanationDe,900),memoryTipDe:text(value.memoryTipDe,400),translation:text(value.translation,500),topic:text(value.topic,100),partOfSpeech:text(value.partOfSpeech,60),explanation:text(value.explanation,900),...(text(value.wordOrigin,200)?{wordOrigin:text(value.wordOrigin,200)}:{}),example:text(value.example,500),exampleDe:text(value.exampleDe,500),memoryTip:text(value.memoryTip,400),forms:(value.version===3&&(value.verbType==='none'||value.explanationLanguage==='en'&&value.verbType==='regular')?[]:Array.isArray(value.forms)?value.forms:[]).slice(0,value.version===3?(value.explanationLanguage==='en'?3:6):14).filter(f=>f&&typeof f.label==='string'&&typeof f.text==='string').map(f=>({label:text(f.label,80),text:text(f.text,200)})),source:'ai',generatedAt:Number.isFinite(value.generatedAt)?value.generatedAt:0};
}
