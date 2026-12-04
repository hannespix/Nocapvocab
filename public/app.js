import {audioAction,createPronunciation,speechLocale,voicePreview} from './pronunciation.js';
import {captureJourneyChapters,chaptersFor,storyForUnlock,mergeStoryBook} from './story-core.js';
import {initJourneyReader} from './journey-reader.js';
import {renderDeviceOptions} from './device-account.js';
import {androidApp, apiFetch, publicOrigin, androidOpenLink, shareAvailable, shareLink, copyText, AndroidRecognition} from './platform.js';
import {initMenu, uiIcon} from './navigation.js';
import {initTestSharing} from './test-sharing.js';
import {normalize,judgeAnswer,answerIssue,assessmentProfile,assessmentKey,verbForms,testProgress,dailySelection,primaryEnglish,learningPool,roundWords,choiceAnswers,localDay,learningStreak,newWord,migrateDatabase,recordAnswer,journeyStatus,isRecallMode,testRecallCount,clearWordRecall,usesMastery,masteryPool,newMastery,roundAnswer,masteredCount,isMasteryConfirmation,advanceMastery,sessionForLanguage,switchLearningLanguage} from './learning-core.js';
import {fetchEducation,fetchImportCards,hasCurrentEducation,renderEducation,resetEducation} from './education.js';
import {CARD_IMPORT_BATCH, IMPORT_CONCURRENCY} from './import-files.js';
import {renderJourney} from './journey.js';
import {rewardMoment,mistakeMoment} from './reward-copy.js';
import {applyEffects,celebrate} from './rewards.js';
import {wisdom} from './wisdom.js';
import {AccountStore} from './account-store.js';
import {initWordCollection} from './word-collection.js';
import {initPrintExport} from './print-export.js';
import {initImport} from './photo-import.js';
import {MAX_IMPORT_PAIRS} from './import-files.js';
import {matchIndex, pairKey, retainWords, retainTest, removeTestWords, saveWordImport} from './word-management.js';
const $=id=>document.getElementById(id),show=(id,visible=true)=>$(id).classList.toggle('hidden',!visible);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const menu=initMenu();
const modes={choice:'Quiz',cards:'Karteikarten',type:'Tippen',speak:'Diktieren'};
const canShareRound=round=>!!round&&round.mode!=='cards';
const modeHints={
 choice:'Ordne die Bedeutung zu und sammle XP.',
 cards:'Schreib die Antwort auf Papier, dreh die Karte um und prüfe dich selbst.',
 type:'Schreib die Lösung aus dem Kopf.',
 speak:'Sag die Lösung und prüfe den erkannten Text.'
};
const guide=$('learningguide'),guideKey='nocapvocab-learning-guide-v1';
let guideDismissed=false;
function rememberGuideDismissal(){
 guideDismissed=true;
 try{localStorage.setItem(guideKey,'dismissed');}catch{}
}
$('guideclose').onclick=()=>{rememberGuideDismissal();guide.close();};
$('openguide').onclick=()=>guide.showModal();
guide.addEventListener('cancel',rememberGuideDismissal);
$('guideexample').onsubmit=event=>{
 event.preventDefault();
 const answer=$('guideanswer').value.trim();
 if(!answer)return $('guideanswer').focus();
 $('guidefeedback').textContent=judgeAnswer(answer,'apple','en',[],{strict:true}).correct
  ?'Richtig. Du hast apple aus dem Kopf geschrieben.'
  :'Die Lösung ist apple. Schreib sie noch einmal.';
};
function showFirstGuide(){
 if(guideDismissed||page!=='learn'||screen!=='home'||db.session||document.querySelector('dialog[open]'))return;
 try{if(localStorage.getItem(guideKey)==='dismissed')return;}catch{}
 guide.showModal();
}
let testSharing=null;
const incomingTestShareId=/^#test=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reopenShare=location.hash==='#share';const incomingChallengeId=/^#challenge=([a-f0-9]{32})$/.exec(location.hash)?.[1];let incomingChallenge=null;
let db,store,page='learn',screen='home',recognition=null,editing=null,undoAction=null,lastRound=null,summaryRound=null,lastLesson='',lastImportTestId='',lastUserId=null,editingTest=null,selectedTestWords=new Set(),syncMessage='Auf diesem Gerät';
const printExport=initPrintExport();
const wordCollection = initWordCollection({
 getDB:()=>db, getWords:()=>languageWords(), getTests:()=>languageTests(),
 persist, render, navigate, toast, decision, editWord, openWordInfo, speak, importCardProgress, prepareImportCards,
 printWords:(words,title)=>printExport.open({title,words,language:db.settings.language})
});
const aiEnabled=()=>store?.user?.ai!==false;
const voicePreference='nocapvocab-pronunciation-mode';
function getVoicePreference(){
 try{return localStorage.getItem(voicePreference)==='device'?'device':'natural';}catch{return 'natural';}
}
const pronunciation=createPronunciation({
 canUseAI:()=>!!store?.user&&aiEnabled()&&getVoicePreference()==='natural',
 showError:message=>toast(message)
});

const journeyReader=initJourneyReader({getDB:()=>db,getUser:()=>store?.user,persist,speak});

const wordImport = initImport({getDB:()=>db, onBusyChange:renderLanguage, aiEnabled});

function toast(text,undo){$('toasttext').textContent=text;undoAction=undo;show('undo',!!undo);show('toast');}
$('closetoast').onclick=()=>show('toast',false);$('undo').onclick=()=>{undoAction?.();show('toast',false);};
function decision(title,text,yes,no){return new Promise(resolve=>{const d=$('decisiondialog');$('decisiontitle').textContent=title;$('decisiontext').textContent=text;$('decisionyes').textContent=yes;$('decisionno').textContent=no;const done=value=>{d.close();resolve(value);};$('decisionyes').onclick=()=>done(true);$('decisionno').onclick=()=>done(false);d.oncancel=e=>{e.preventDefault();done(false);};d.showModal();});}
function showSyncConflict(label,field,device,account){
 const dialog=$('syncconflictdialog');
 const fields={en:'Vokabel',de:'Übersetzung',name:'Name',date:'Datum',topic:'Thema',lesson:'Lektion',context:'Kontext',profile:'Testanforderung'};
 const describe=value=>{
  if(value===undefined)return 'Entfernt';
  if(typeof value!=='object'||value===null)return String(value);
  if(value.id)return [value.en,value.de,value.name].filter(Boolean).join(' · ');
  if(value.items)return (value.testName||value.lesson||'Lernrunde')+' · '+(value.mastery?.attempts??value.results?.length??0)+' Antworten';
  if(value.direction)return directionLabel(value.direction,db.settings.language)+' · '+goalLabel(value.activity);
  return JSON.stringify(value);
 };
 $('syncconflicttitle').textContent=label+' · '+(fields[field]||field);
 $('syncdevicevalue').textContent=describe(device);
 $('syncaccountvalue').textContent=describe(account);
 return new Promise(resolve=>{
  function done(choice){dialog.close();resolve(choice);}
  $('keepsynclocal').onclick=()=>done(true);
  $('keepsyncremote').onclick=()=>done(false);
  dialog.oncancel=event=>{event.preventDefault();done(false);};
  dialog.showModal();
 });
}
function stopSpeech(){
 recognition?.abort();recognition=null;
 pronunciation.stop();
}
function speak(text,language,button,deviceOnly=false){return pronunciation.speak(text,language,button,deviceOnly);}
function persist(){store.save(db);}
const languageName=lang=>lang==='fr'?'Französisch':'Englisch';
const locale=lang=>speechLocale[lang]||'de-DE';
const languageWords=()=>db.words.filter(w=>(w.language||'en')===db.settings.language);
const languageTests=()=>db.tests.filter(t=>(t.language||'en')===db.settings.language);
const selectedTest=()=>db.settings.target==='test'?db.tests.find(t=>t.id===db.settings.testId):null;
const directionLabel=(direction,language)=>direction==='de'?'Deutsch → '+languageName(language):
 direction==='en'?languageName(language)+' → Deutsch':'Gemischt';
const goalLabel=activity=>activity==='dictate'?'Diktieren':activity==='forms'?'Drei Stammformen':'Richtig schreiben';
function selectTest(test){
 switchLearningLanguage(db,test.language);
 if(db.session&&db.session.testId!==test.id)return;
 const profile=assessmentProfile(test.profile);
 Object.assign(db.settings,{target:'test',testId:test.id,topic:'',lesson:'',
  focus:'due',testPractice:'round',direction:profile.direction,mode:profile.activity==='dictate'?'speak':'type'});
}
function testWords(test){
 const ids=new Set(test.wordIds);
 return db.words.filter(word=>ids.has(word.id));
}
function roundPlan(settings,test,full=false){
 const pool=test?testWords(test):learningPool(db,{...settings,focus:'all'});
 if(full)return {words:pool,repeat:0,fresh:0};
 if(['difficult','new'].includes(settings.focus)&&!test)return {words:roundWords(pool,{...settings,lesson:''}),repeat:0,fresh:0};
 return dailySelection(pool,settings.size,test,Date.now(),settings.focus);
}
function finishReady(session){
 if(!roundAnswer(session))return false;
 return session.mastery?masteredCount(session)===session.items.length:session.index===session.items.length-1;
}
function applyAssessmentDefaults(state){
 for(const test of state.tests){
  if(test.profile)continue;
  test.profile=assessmentProfile();test.proof={};
  if(!state.session&&state.settings.target==='test'&&state.settings.testId===test.id){
   Object.assign(state.settings,{testPractice:'round',mode:'type',focus:'due',direction:test.profile.direction});
  }
 }
 return state;
}

function showJourney(from=null){
 const lang=db.session?.language||db.settings.language,journey=journeyStatus(db,lang);
 if(journey.stations>0&&!chaptersFor(db.storyBook,lang,journey.testId||'').length){
  const entry=storyForUnlock(db,lang,{testId:journey.testId,step:journey.stations});
  if(entry){db.storyBook=mergeStoryBook(db.storyBook,[entry]);persist();}
 }
 renderJourney(db,id=>{db.journey.avatar=id;persist();showJourney();},{from});
 journeyReader.showJourney(lang,journey);
}
function renderLanguage(){
 const lang=db.settings.language,name=languageName(lang),busy=wordImport.isBusy(),draft=wordImport.hasDraft();
 $('language').value=lang;
 const hasOtherSession=Boolean(sessionForLanguage(db,lang==='en'?'fr':'en'));
 for(const option of $('language').options){
  option.textContent=languageName(option.value)+(option.value!==lang&&hasOtherSession?' · Runde pausiert':'');
 }
 $('headerlanguage').textContent=lang.toUpperCase();
 $('headerlanguage').setAttribute('aria-label','Lernsprache: '+name);
 $('menulanguagehint').textContent=busy?'Der Import läuft. Danach kannst du die Sprache wechseln.':
  draft?'Speichere oder verwirf zuerst den offenen Import.':
  'Beim Sprachwechsel wird deine offene Runde pausiert. Du kannst sie später fortsetzen.';
 $('language').disabled=busy;
 show('openlanguageimport',draft||busy);
 $('editforeignlabel').textContent=name;
 $('aliasforeignlabel').textContent=name+' – weitere richtige Antworten';
 $('pairlabel').textContent=name+' und Deutsch · ein Paar pro Zeile';
 $('pairs').placeholder=lang==='fr'?'Französisches Wort ; deutsche Übersetzung':'Englisches Wort ; deutsche Übersetzung';
 $('direction').options[1].textContent=name+' → Deutsch';
 $('direction').options[2].textContent='Deutsch → '+name;
}
$('language').onchange=()=>{
 const next=$('language').value,previous=db.settings.language,session=db.session;
 renderLanguage();
 if(next===previous||!['en','fr'].includes(next)||wordImport.isBusy())return;
 if(wordImport.hasDraft()){
  $('menulanguagehint').textContent='Speichere oder verwirf zuerst den offenen Import. Danach kannst du zu '+languageName(next)+' wechseln.';
  $('openlanguageimport').focus();
  return;
 }
 stopSpeech();
 switchLearningLanguage(db,next);
 setScreen('home');
 $('wordsearch').value='';
 wordCollection.reset();
 wordImport.reset();
 lastLesson='';lastImportTestId='';
 show('learnimported',false);$('saved').textContent='';
 persist();render();
 menu.close();
 $('headerlanguage').focus();
 if(db.session)toast('Deine Runde auf '+languageName(next)+' ist bereit zum Fortsetzen.');
 else if(session)toast('Deine Runde auf '+languageName(previous)+' ist pausiert.');
};
$('openjourney').onclick=()=>navigate('journey');
function selectSummaryScope(){
 if(!summaryRound)return;
 switchLearningLanguage(db,summaryRound.language);
 const test=db.tests.find(entry=>entry.id===summaryRound.testId&&entry.language===summaryRound.language);
 db.settings.target=test?'test':'everyday';
 if(test)db.settings.testId=test.id;
}
function startTyping(){db.settings.mode=assessmentProfile(selectedTest()?.profile).activity==='dictate'?'speak':'type';persist();setScreen('home');navigate('learn');startRound();}
$('journeylearn').onclick=()=>{
 if(db.session){setScreen('session');navigate('learn');renderQuestion();}
 else if(!isRecallMode(db.settings.mode))startTyping();
 else{setScreen('home');navigate('learn');}
};
$('summaryjourney').onclick=()=>{selectSummaryScope();persist();navigate('journey');showJourney(summaryRound?.journeyStart??null);};
$('summarychapter').onclick=()=>{
 const book=db.storyBook,entry=book.find(chapter=>chapter.id===summaryRound?.storyIds?.[0]);
 if(!entry)return;
 const test=db.tests.find(row=>row.id===entry.testId);
 if(test)selectTest(test);
 else{
  switchLearningLanguage(db,entry.language);
  Object.assign(db.settings,{target:'everyday',topic:'',lesson:'',focus:'due'});
 }
 persist();navigate('journey');journeyReader.open(entry.id);
};

$('summaryrecall').onclick=()=>{selectSummaryScope();startTyping();};
function lessons(){return [...new Set(languageWords().map(w=>w.lesson))].sort((a,b)=>a.localeCompare(b,'de'));}
function topics(){return [...new Set(languageWords().map(w=>w.topic).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));}
function topicOptions(select,value){select.replaceChildren(new Option('Alle Themen',''),...topics().map(t=>new Option(t,t)));select.value=topics().includes(value)?value:'';}
function renderTopics(){topicOptions($('learntopic'),db.settings.topic);topicOptions($('wordtopic'),$('wordtopic').value);$('topiclist').replaceChildren(...[...new Set(['Küche','Schule','Arbeit',...topics()])].map(t=>new Option(t,t)));}
function options(select,value){select.replaceChildren(new Option('Alle Lektionen',''),...lessons().map(l=>new Option(l,l)));select.value=lessons().includes(value)?value:'';}
function render(){if(!db)return;show('enrichword',aiEnabled());renderLanguage();lastRound=db.recentRound||lastRound;show('sharelast',canShareRound(lastRound));applyEffects(db.preferences);renderDisplayPreferences();renderTopics();const previousImportTest=$('importtest').value;$('importtest').replaceChildren(new Option('Nur in meiner Sammlung speichern',''),new Option('Neuen Test anlegen …','__new__'),...languageTests().map(t=>new Option(t.name,t.id)));$('importtest').value=[...$('importtest').options].some(o=>o.value===previousImportTest)?previousImportTest:'';renderImportTarget();options($('learnlesson'),db.settings.lesson);options($('filter'),$('filter').value);$('lessonlist').replaceChildren(...lessons().map(l=>new Option(l,l)));renderHome();renderWords();wordImport.refreshMatches();renderAccount();if(screen==='session')renderQuestion();if(page==='journey')showJourney();}
function setScreen(value){screen=value;show('learnhome',value==='home');show('sessionview',value==='session');show('summaryview',value==='summary');}
function navigate(name){menu.close();if(!['learn','words','import','journey'].includes(name))name='learn';stopSpeech();page=name;for(const id of ['learn','words','import','journey'])show(id,id===name);document.querySelectorAll('[data-tab]').forEach(b=>{const active=b.dataset.tab===name;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});history.replaceState(null,'','#'+name);if(name==='journey')showJourney();if(name==='words')renderWords();if(name==='learn'&&screen==='home')renderHome();window.scrollTo({top:0});}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.tab)));$('brandhome').onclick=()=>{setScreen('home');navigate('learn');};window.addEventListener('hashchange',()=>{const id=/^#test=([a-f0-9]{32})$/.exec(location.hash)?.[1];const challenge=/^#challenge=([a-f0-9]{32})$/.exec(location.hash)?.[1];if(id)testSharing?.openShared(id);else if(challenge){navigate('learn');loadChallenge(challenge);}else navigate(location.hash.slice(1));});
function renderHome(){renderLanguage();const s=db.settings,active=db.session,mastery=active?!!active.mastery:usesMastery(s);renderTestLibrary();$('learnlesson').value=s.lesson;document.querySelectorAll('[data-learn-target]').forEach(b=>{b.classList.toggle('active',b.dataset.learnTarget===s.target);b.setAttribute('aria-pressed',b.dataset.learnTarget===s.target);b.disabled=!!active;});show('lessonsetup',s.target!=='test');show('testsetup',s.target==='test');$('testselection').replaceChildren(...(languageTests().length?languageTests().map(t=>new Option(t.name,t.id)):[new Option('Noch kein Test angelegt','')]));$('testselection').value=s.testId;$('testselection').disabled=!!active||!languageTests().length;$('newtest').disabled=!!active;$('edittest').disabled=!!active;$('testpractice').value=s.testPractice;$('testpractice').disabled=!!active;for(const id of ['roundsize','focus','learntopic'])$(id).closest('label').classList.toggle('hidden',mastery||s.target==='test'&&id!=='roundsize');show('masteryhint',mastery);const test=db.tests.find(t=>t.id===s.testId);show('edittest',!!test);$('testmeta').textContent=test?test.wordIds.filter(id=>db.words.some(w=>w.id===id)).length+' Wörter'+(test.date?' · Test am '+new Date(test.date+'T12:00:00').toLocaleDateString('de'):'')+' · Nur diese Wörter werden geübt.':'Speichere einen Test mit genau den Wörtern, die drankommen.';document.querySelectorAll('[name=mode]').forEach(r=>{r.checked=r.value===s.mode;r.disabled=!!active;});for(const [id,key] of [['roundsize','size'],['direction','direction'],['focus','focus'],['learntopic','topic']]){$(id).value=s[key];$(id).disabled=!!active;}$('learnlesson').disabled=!!active;
 const mode=active?.mode||s.mode;
 const scope=selectedTest(),profile=active?.assessment||assessmentProfile(scope?.profile);
 const direction=scope?profile.direction:s.direction;
 $('direction').closest('label').classList.toggle('hidden',!!scope);
 const plan=active?null:roundPlan(s,scope,mastery);
 const wordCount=active?.items.length??plan.words.length;
 const breakdown=plan&&!active?[plan.repeat?plan.repeat+' wiederholen':'',plan.fresh?plan.fresh+' neu':''].filter(Boolean).join(' + '):'';
 const goal=directionLabel(direction,s.language)+' · '+goalLabel(profile.activity);
 $('roundtestprofile').textContent=scope?goal:'';
 $('roundgoal').textContent=scope?goal:'';
 show('roundgoal',!!scope);
 $('optionssummary').textContent=mastery?'Ganzer Test':s.size+' Wörter'+(scope?'':' · '+directionLabel(s.direction,s.language));
 $('roundsummary').textContent=modes[mode]+' · '+languageName(active?.language||s.language);
 $('roundmodehint').textContent=modeHints[mode]+(mode==='cards'?' Für deinen Lernstand zählen Tippen und Diktieren.':scope&&mode==='choice'?' Hier übst du die Bedeutungen.':scope&&mode!==(profile.activity==='dictate'?'speak':'type')?' Für diese Testreise wählst du '+(profile.activity==='dictate'?'Diktieren.':'Tippen.'):'');
 $('masteryhint').textContent='Jedes Wort kommt nach dem ersten Treffer noch einmal in dieser Runde.';
 $('rounddetails').textContent=(active?.testName||scope?.name||s.lesson||'Alle meine Wörter')+' · '+wordCount+(wordCount===1?' Wort':' Wörter');
 $('poolhint').textContent=active
  ?finishReady(active)?'Die letzte Antwort ist geprüft.':mastery?masteredCount(active)+' von '+wordCount+' in dieser Runde bestätigt.':active.results.length+' von '+wordCount+' beantwortet.'
  :wordCount?mastery?'Jedes Wort kommt nach der ersten richtigen Antwort kurz wieder.':
    breakdown||'Runde bereit.'
  :scope?.wordIds.length||languageWords().length?'Für diese Auswahl sind gerade keine Wörter fällig.':'Füge zuerst '+languageName(s.language)+'-Vokabeln hinzu.';
 $('start').textContent=active?(finishReady(active)?'Runde abschließen':'Runde fortsetzen'):mastery?'Test starten':'Heute üben';
 $('start').disabled=!active&&!wordCount;
 show('freshround',!!active);
 show('fulltest',!active&&!!scope?.wordIds.length&&!mastery);
 show('emptyround',!active&&(!languageWords().length||!!scope&&!scope.wordIds.length||s.target==='test'&&!scope));
 $('emptyround').textContent=scope&&!scope.wordIds.length?'Wörter zum Test hinzufügen':s.target==='test'&&!scope?'Test anlegen':languageName(s.language)+'-Wörter hinzufügen';
 show('practiceall',!active&&!scope&&!wordCount&&!!languageWords().length&&s.focus!=='all');
 $('todaycount').textContent=db.history[localDay()]?.total||0;$('wordcount').textContent=languageWords().length;$('mastered').textContent=languageWords().filter(w=>w.recalled).length;$('learningdays').textContent=learningStreak(db.history);$('accuracy').textContent=(db.total?Math.round(db.correct/db.total*100):0)+' %';$('total').textContent=db.total;$('stars').textContent=db.stars;$('levelname').textContent='Level '+(Math.floor(db.stars/100)+1);$('levelpoints').textContent=(db.stars%100)+' / 100 XP';$('levelprogress').value=db.stars%100;
 const journey=journeyStatus(db);$('homerank').textContent=journey.rank;$('homejourneyhint').textContent=journey.testId?`${journey.testName} · ${journey.distance} von ${journey.goal} aus dem Kopf`:journey.distance+(journey.distance===1?' Schritt · ':' Schritte · ')+(20-journey.position%20)+' bis zur nächsten Station';$('weekhistory').replaceChildren();for(let i=6;i>=0;i--){const day=new Date();day.setDate(day.getDate()-i);const n=db.history[localDay(day)]?.total||0;const cell=el('div',undefined,'week-day'+(n?' done':''));cell.append(el('span',day.toLocaleDateString('de',{weekday:'short'})),el('strong',n));cell.title=n+' Antworten am '+day.toLocaleDateString('de');$('weekhistory').append(cell);}
}
$('setupform').addEventListener('change',event=>{if(db.session)return;
 if(event.target.id==='testselection'){
  const test=db.tests.find(entry=>entry.id===event.target.value);
  if(test)selectTest(test);
  persist();renderHome();return;
 }
 db.settings={...db.settings,topic:$('learntopic').value,testId:$('testselection').value,testPractice:$('testpractice').value,lesson:$('learnlesson').value,mode:document.querySelector('[name=mode]:checked').value,size:Number($('roundsize').value),direction:$('direction').value,focus:$('focus').value};persist();renderHome();});
$('menutestlearn').onclick=()=>{if(db.session){menu.close();toast('Beende zuerst deine offene Runde, um einen Test auszuwählen.');return;}document.querySelector('[data-learn-target="test"]').click();menu.open('round');};
$('crewbutton').onclick=()=>{if(canShareRound(lastRound)){$('sharechallenge').click();return;}setScreen('home');navigate('learn');toast('Spiel zuerst eine Runde. Danach kannst du genau diese Runde teilen.');$('start').focus({preventScroll:false});};
$('setupform').onsubmit=e=>{e.preventDefault();if(db.session){if(finishReady(db.session))$('next').click();else{setScreen('session');renderQuestion();}}else startRound();};
$('freshround').onclick=async()=>{if(await decision('Eine neue Runde?','Deine bisherigen Antworten und Lernpunkte bleiben erhalten. Die offene Runde wird beendet.','Neue Runde vorbereiten','Runde behalten')){db.session=null;persist();renderHome();}};
$('fulltest').onclick=()=>startRound(null,null,true);
$('emptyround').onclick=()=>{
 const test=selectedTest();
 if(db.settings.target==='test'&&!test)return openTest();
 if(test&&!test.wordIds.length&&languageWords().length)return openTest(test.id);
 navigate('import');
 if(test){$('importtest').value=test.id;renderImportTarget();}
};
$('practiceall').onclick=()=>{db.settings.focus='all';persist();renderHome();};
function startRound(ids,mode,full=false){
 if(ids?.length){const first=db.words.find(w=>w.id===ids[0]);if(first)switchLearningLanguage(db,first.language||'en');}
 if(db.session){persist();setScreen('home');navigate('learn');return;}
 const settings=db.settings,test=selectedTest(),assessment=test?assessmentProfile(test.profile):null;
 const mastery=!ids&&(full||usesMastery(settings));
 const byId=ids?new Map(db.words.map(word=>[word.id,word])):null;
 const selected=ids?ids.map(id=>byId.get(id)).filter(Boolean):roundPlan(settings,test,mastery).words;
 if(!selected.length){toast('Für diese Runde sind keine Wörter vorhanden.');return;}
 const direction=assessment?.direction||settings.direction,roundMode=mode||settings.mode;
 if(roundMode!=='choice'&&assessment?.activity==='forms'&&selected.some(word=>verbForms(word).length!==3)){
  toast('Zu einigen Wörtern fehlen die drei Stammformen. Prüfe die Testliste.');return;
 }
 const items=selected.map(w=>({id:w.id,from:direction==='random'?(Math.random()<.5?'en':'de'):direction}));
 db.session={language:settings.language,journeyStart:journeyStatus(db,settings.language,test?.id||'').distance,
  testId:test?.id||'',testName:test?.name||'',assessment,items,results:[],index:0,lesson:settings.lesson,
  mode:roundMode,stars:0,...(mastery?{mastery:newMastery(items)}:{})};
 persist();setScreen('session');navigate('learn');renderQuestion();
}
function current(){
 const s=db.session;if(!s)return null;
 const item=s.items[s.index],savedWord=db.words.find(w=>w.id===item?.id);
 const w=savedWord&&item.challengeWord?{...savedWord,...item.challengeWord}:savedWord;
 if(!w)return null;
 const to=item.from==='en'?'de':'en',answerLang=to==='en'?(w.language||'en'):'de';
 const forms=s.assessment?.activity==='forms'&&s.mode!=='choice',strict=s.assessment?.spelling==='strict'&&s.mode!=='choice';
 const related=s.challenge?[]:db.words.filter(other=>other.id!==w.id&&(other.language||'en')===(w.language||'en')&&normalize(other[item.from])===normalize(w[item.from]));
 const expected=forms?verbForms(w).join(' – '):to==='en'?primaryEnglish(w.en):w.de;
 const aliases=[...(w.aliases?.[to]||[])];
 if(!strict&&!forms){
  if(!s.testId)aliases.push(...related.map(other=>to==='en'?primaryEnglish(other.en):other.de));
  if(to==='en')aliases.push(w.en);
 }
 const knownAnswer=normalize(to==='en'?primaryEnglish(w.en):w.de);
 const context=w.context&&!normalize(w.context).includes(knownAnswer)?w.context:related.length?w.topic:'';
 return {s,w,item,to,answerLang,expected,aliases,assessment:{forms,strict,spoken:s.mode==='speak'},context};
}
function showFlashCard(c,result,prompt){
 const card=el('section',undefined,'flash-card');
 const side=el('p',undefined,'flash-card-side');
 const word=el('h1');
 word.tabIndex=-1;
 const controls=el('div',undefined,'flash-card-actions');
 const audio=el('div',undefined,'flash-card-audio');
 const flip=el('button','Karte umdrehen','primary large');
 flip.type='button';
 const mark=(text,correct)=>{
  const b=el('button',text,correct?'primary large':'secondary large');
  b.type='button';
  b.onclick=()=>check('',correct);
  return b;
 };
 function showSide(back,focus=false){
  const lang=back?c.answerLang:c.item.from==='en'?(c.w.language||'en'):'de';
  const text=back?c.expected:prompt;
  side.textContent=back?'Rückseite · Lösung':'Vorderseite';
  word.textContent=text;
  word.lang=locale(lang);
  audio.replaceChildren(audioAction(speak,text,lang,{label:back?'Lösung anhören':'Vorderseite anhören'}));
  card.classList.toggle('flipped',back);
  if(back&&!result)controls.replaceChildren(mark('Noch üben',false),mark('Gewusst',true));
  if(focus)word.focus({preventScroll:true});
 }
 flip.onclick=()=>{stopSpeech();showSide(true,true);};
 if(!result)controls.append(flip);
 card.append(side,word,audio,controls);
 $('answers').append(card);
 showSide(!!result);
}
function renderQuestion(){renderLanguage();stopSpeech();const c=current();if(!c){db.session=null;setScreen('home');renderHome();return;}const {s,w,item,to,answerLang,expected,aliases,context,assessment}=c;const result=roundAnswer(s);$('sessionmode').textContent=s.mode==='choice'?'Quiz · Einstieg':modes[s.mode];$('sessiontest').textContent=s.testName?'Test: '+s.testName:'';show('sessiontest',!!s.testName);const progress=$('roundprogress');
 const answered=s.mastery?masteredCount(s):s.results.length;
 $('round').textContent=(s.mastery?answered:s.index+1)+' / '+s.items.length+(s.mastery?(isRecallMode(s.mode)?' bestätigt':' geübt'):'');
 progress.max=s.items.length;progress.value=answered;progress.setAttribute('aria-label',s.mastery?'Bestätigte Testwörter':'Fortschritt dieser Runde');$('ask').textContent=assessment.forms?'SCHREIB DIE DREI STAMMFORMEN':to==='en'?'WAS HEISST DAS AUF '+languageName(w.language).toUpperCase()+'?':'WAS HEISST DAS AUF DEUTSCH?';const prompt=item.from==='en'?primaryEnglish(w.en):w.de;$('question').textContent=prompt;$('questioncontext').textContent=context;show('questioncontext',!!context);$('listen').onclick=()=>speak(prompt,item.from==='en'?(w.language||'en'):'de',$('listen'));$('answers').replaceChildren();show('feedback',false);show('next',false);show('wisdom',false);$('wisdom').open=false;
 document.querySelector('.exercise').classList.toggle('flashcard-exercise',s.mode==='cards');
 if(s.mode==='cards'){
  showFlashCard(c,result,prompt);
 }else if(s.mode==='choice'){if(!item.choices){
  let candidates=db.words;
  if(s.testId||s.challenge){
   const wordsById=new Map(db.words.map(word=>[word.id,word]));
   candidates=s.items.map(i=>i.challengeWord?{...wordsById.get(i.id),...i.challengeWord}:wordsById.get(i.id)).filter(Boolean);
  }
  item.choices=choiceAnswers(w,candidates,to,aliases);
  if(!s.challenge&&item.choices.length<4)item.choices=choiceAnswers(w,db.words,to,aliases);
  persist();
 }
 const choices=item.choices;
 if(!s.challenge&&choices.length<2&&!result){
  const practice=el('button','Neue Tipprunde starten','primary large');
  practice.onclick=()=>{db.session=null;startTyping();};
  $('answers').append(el('p','Für ein Quiz fehlen hier weitere sinnvolle Auswahlantworten.','hint'),practice);return;
 }
 const grid=el('div',undefined,'choice-grid');choices.forEach(value=>{const b=el('button',value,'choice');b.type='button';b.disabled=!!result;b.onclick=()=>check(value);if(result&&judgeAnswer(value,expected,answerLang,aliases).correct)b.classList.add('correct');if(result&&!result.correct&&value===result.answer)b.classList.add('wrong');grid.append(b);});$('answers').append(grid);
 }else{const form=el('form',undefined,'answer-form'),label=el('label',s.mode==='speak'?'Erkannter Text – bei Bedarf korrigieren':'Deine Antwort');label.htmlFor='answerinput';const input=el('input');input.id='answerinput';input.autocomplete='off';input.spellcheck=false;input.autocapitalize='off';input.setAttribute('autocorrect','off');if(assessment.forms)input.placeholder='Grundform, Vergangenheit, Partizip';input.lang=locale(answerLang);input.value=result?.answer||'';input.disabled=!!result;
 if(s.mode==='speak'){
  const tools=el('div',undefined,'speech-tools');
  const mic=el('button','Antwort sprechen','secondary');
  const hint=el('p','Prüfe, ob die richtigen Wörter erkannt wurden.');
  const permission=el('button','App-Berechtigungen öffnen','text-button hidden');
  permission.type='button';
  permission.onclick=()=>androidApp?.openPermissionSettings?.();
  mic.type='button';
  mic.disabled=!!result;
  const Recognition=androidApp?.listen?AndroidRecognition:(window.SpeechRecognition||window.webkitSpeechRecognition);
  if(!Recognition){
   mic.disabled=true;
   hint.textContent='Dieser Browser unterstützt kein Diktieren. Du kannst die Antwort hier eingeben oder das Tastaturmikrofon nutzen.';
  }
  mic.onclick=()=>{
   stopSpeech();
   const rec=new Recognition();
   recognition=rec;
   rec.lang=locale(answerLang);
   rec.maxAlternatives=3;
   rec.interimResults=false;
   mic.disabled=true;
   permission.classList.add('hidden');
   hint.textContent='Ich höre zu …';
   rec.onresult=e=>{
    input.value=e.results[0][0].transcript;
    hint.textContent='Stimmen die erkannten Wörter? Du kannst den Text vor dem Prüfen korrigieren.';
    input.focus();
   };
   rec.onerror=e=>{
    hint.textContent=e.error==='not-allowed'?'Bitte Mikrofon erlauben oder die Antwort eingeben.':e.error==='unavailable'?'Diktieren ist für diese Sprache gerade nicht verfügbar. Du kannst die Antwort tippen.':'Nicht verstanden. Versuche es noch einmal oder korrigiere den Text.';
    if(e.error==='not-allowed'&&androidApp?.openPermissionSettings)permission.classList.remove('hidden');
   };
   rec.onend=()=>{mic.disabled=false;recognition=null;};
   try{rec.start();}catch{mic.disabled=false;hint.textContent='Das Mikrofon konnte nicht gestartet werden. Bitte erneut versuchen.';}
  };
  tools.append(mic,hint,permission);
  form.append(tools);
 }
 const submit=el('button','Antwort prüfen','primary large');submit.type='submit';submit.disabled=!!result;form.append(label,input,submit);form.onsubmit=e=>{e.preventDefault();if(input.value.trim())check(input.value);else input.focus();};$('answers').append(form);if(!result&&s.mode==='type')setTimeout(()=>input.focus({preventScroll:true}),50);
 }if(result)renderFeedback(result,c);
}
function check(answer,selfAssessment){
 const c=current();if(!c||roundAnswer(c.s))return;
 stopSpeech();
 const verdict=c.s.mode==='cards'?{correct:selfAssessment===true,variant:false}:
  judgeAnswer(answer,c.expected,c.answerLang,c.aliases,c.assessment);
 const word=db.words.find(w=>w.id===c.w.id)||c.w;
 const previousLevel=Math.floor(db.stars/100),previousJourney=journeyStatus(db),recalled=word.recalled;
 const beforeGeneral=previousJourney.testId?journeyStatus(db,word.language,''):null;
 const earned=recordAnswer(db,word,verdict.correct,Date.now(),c.s.mode,c.s.testId,{from:c.item.from,profile:c.s.assessment||{},scoped:!!c.s.assessment});
 const nextJourney=journeyStatus(db);
 const unlocked=verdict.correct?captureJourneyChapters(db,word.language,previousJourney,nextJourney,word.id):[];
 if(verdict.correct&&beforeGeneral)unlocked.push(...captureJourneyChapters(db,word.language,beforeGeneral,journeyStatus(db,word.language,''),word.id));
 if(unlocked.length)c.s.storyIds=[...new Set([...(c.s.storyIds||[]),...unlocked])];
 c.s.stars+=earned;
 const rewardOptions={streak:db.streak,comeback:c.s.results.at(-1)?.correct===false,
  rankUp:nextJourney.rank!==previousJourney.rank?nextJourney.rank:'',levelUp:Math.floor(db.stars/100)>previousLevel};
 const moment=verdict.correct?rewardMoment(rewardOptions):null;
 const learned=verdict.correct&&isRecallMode(c.s.mode)&&(nextJourney.testId?nextJourney.distance>previousJourney.distance:!recalled&&!!word.recalled);
 c.s.results.push({cheer:moment?.headline||mistakeMoment(),earned,id:c.w.id,from:c.item.from,answer,expected:c.expected,...verdict,learned,chapter:unlocked.length>0});
 if(c.s.mastery)c.s.mastery.attempts++;
 persist();renderQuestion();$('feedback').focus({preventScroll:true});$('feedback').scrollIntoView({block:'nearest'});
 if(moment&&(!db.preferences.quiet||rewardOptions.rankUp||rewardOptions.levelUp))celebrate(earned,db.preferences,{...rewardOptions,moment});
 else if(moment&&db.preferences.rewardSayings)$('feedback').append(el('small','+'+earned+' XP','quiet-xp'));
}
function wordLinks(container,word,language=db.settings.language){container.replaceChildren();const term=primaryEnglish(word).replace(/^to\s+/i,'').split(/\s*[;|]\s*/)[0].trim();if(!term){container.append(el('p','Gib zuerst ein Wort ein.','hint'));return;}for(const [label,base] of [['Wörterbuch (Wiktionary)','https://en.wiktionary.org/wiki/Special:Search?search='],[(language==='fr'?'Französische':'Englische')+' Wikipedia','https://'+language+'.wikipedia.org/wiki/Special:Search?search=']]){const a=el('a',label);a.href=base+encodeURIComponent(term);a.target='_blank';a.rel='noopener noreferrer';container.append(a);}}
function renderFeedback(result,c){
 $('wisdom').querySelector('h2').textContent=c.w.language==='fr'?'Plus qu’un mot.':'More than a word.';
 const box=$('feedback');
 const {sayings,rewardSayings,quiet}=db.preferences;
 const cards=c.s.mode==='cards';
 const title=cards?(result.correct?'Gewusst':'Zum Wiederholen'):(result.correct?(rewardSayings?(result.cheer||'Sitzt!'):'Richtig.'):'Noch nicht ganz.');
 box.replaceChildren(el('strong',title));
 box.classList.toggle('wrong',!result.correct);
 let message='Die Antwort lautet: '+c.expected;
 if(result.correct){
  const recall=isRecallMode(c.s.mode);
  message=recall?(result.learned?'Richtig. Für deine Reise gespeichert.':c.s.mode==='speak'?'Der erkannte Text stimmt.':'Richtig geschrieben.'):'Im Quiz richtig zugeordnet.';
  if(c.s.mastery)message+=isMasteryConfirmation(c.s)?(recall?' Wort bestätigt.':' Im Quiz bestätigt.'):' Dieses Wort kommt gleich wieder.';
 }
 if(result.variant)message+=' Schreibweise auf deiner Karte: '+c.expected+'.';
 if(cards){
  if(c.s.mastery&&result.correct)box.append(el('p',isMasteryConfirmation(c.s)?'In dieser Runde geübt.':'Diese Karte kommt gleich wieder.'));
 }else box.append(el('p',message));
 if(result.chapter)box.append(el('p','Neues Kapitel im Reisebuch.','chapter-unlock'));
 if(!cards)box.append(audioAction(speak,c.expected,c.answerLang,{label:'Lösung anhören'}));

 if(!result.correct){
  const issue=cards?'':answerIssue(result.answer,c.expected,c.answerLang,c.aliases,c.assessment);
  if(issue)box.append(el('p',issue));
  if(isRecallMode(c.s.mode)){
   const correction=el('form',undefined,'guide-example');
   const input=el('input'),submit=el('button','Korrektur prüfen','secondary');
   input.setAttribute('aria-label','Lösung selbst korrigieren');input.lang=locale(c.answerLang);
   input.autocomplete='off';input.spellcheck=false;input.autocapitalize='off';input.required=true;
   correction.append(input,submit);
   correction.onsubmit=event=>{
    event.preventDefault();
    if(judgeAnswer(input.value,c.expected,c.answerLang,c.aliases,{...c.assessment,spoken:false}).correct){
     correction.replaceWith(el('p','Korrektur richtig. Versuche es später noch einmal aus dem Kopf.','hint'));
    }else{input.setCustomValidity('Vergleiche deine Antwort mit der Lösung.');input.reportValidity();}
   };
   input.oninput=()=>input.setCustomValidity('');
   const retry=el('details');retry.append(el('summary','Antwort korrigieren'),correction);box.append(retry);
  }
  if(!cards&&sayings&&!quiet&&result.cheer)box.append(el('small',result.cheer,'hint'));
 }
 if(c.s.mastery&&!result.correct)box.append(el('p','Dieses Wort kommt gleich wieder.'));
 if(!rewardSayings&&result.correct&&result.earned)box.append(el('small','+'+result.earned+' XP','quiet-xp'));
 show('feedback');show('next');const finished=c.s.mastery?masteredCount(c.s)===c.s.items.length:c.s.index===c.s.items.length-1;
 $('next').textContent=finished?(c.s.mastery?'Test abschließen':'Runde abschließen'):c.s.mastery&&c.s.mastery.pending.length===1?'Noch einmal aus dem Kopf':'Nächstes Wort';
 show('wisdom',db.preferences.explanations);
 if(!db.preferences.explanations){$('educationblock').replaceChildren();return;}
 const info=c.w.language==='fr'?null:wisdom[normalize(primaryEnglish(c.w.en)).replace(/^to /,'')];
 wordLinks($('learnlinks'),c.w.en,c.w.language||'en');
 $('wisdomcontext').textContent=c.w.context||'';
 show('wisdomcontext',!!c.w.context);show('wisdomtip',!!info);show('wisdomexample',!!info);show('wisdomlisten',!!info);
 if(info){$('wisdomtip').textContent=info[1];$('wisdomexample').textContent=info[2];$('wisdomlisten').onclick=()=>speak(info[2],'en',$('wisdomlisten'));}
 showWordEducation(c);
}
function renderSummaryFeedback(s){
 const quiz=s.mode==='choice',correct=s.mastery?s.items.length:s.results.filter(r=>r.correct).length;
 const perfect=s.mastery?s.mastery.mistakes===0:correct===s.items.length;
 const sayings=db.preferences.rewardSayings;
 $('summarytitle').textContent=s.mode==='cards'?'Karteikarten-Runde abgeschlossen':sayings
  ?quiz?'QUIZ GESCHAFFT!':s.mastery?'ALLE WÖRTER BESTÄTIGT!':perfect?'PERFECT RUN!':correct>=s.items.length/2?'STARK GESPIELT!':'RUNDE GESCHAFFT!'
  :quiz?'Quiz abgeschlossen':s.mastery?'Test abgeschlossen':'Runde abgeschlossen';
 if(s.challenge){
  const theirs=s.challenge.correct;
  const comparison=sayings?(correct>theirs?'Du hast den geteilten Lernstand übertroffen.':correct===theirs?'Gleichstand. Gemeinsam gut gelernt.':'Eine neue Bestmarke wartet.'):'Ergebnis der Challenge';
  $('challengecomparison').replaceChildren(el('strong',comparison),el('p',`Du: ${correct} / ${s.items.length} · ${s.challenge.nickname}: ${theirs} / ${s.items.length}`));
 }
}
$('next').onclick=()=>{
 const s=db.session;
 if(!s||!roundAnswer(s))return;
 const ongoing=s.mastery?advanceMastery(s):s.index+1<s.items.length;
 if(ongoing){
  if(!s.mastery)s.index++;
  persist();renderQuestion();$('question').closest('.exercise').scrollIntoView({block:'start',behavior:'instant'});return;
 }
 summaryRound=s;
 if(!s.mastery){lastRound=structuredClone(s);db.recentRound=lastRound;show('sharelast',canShareRound(lastRound));}
 db.session=null;persist();setScreen('summary');renderLanguage();
 show('summarychapter',!!s.storyIds?.length);
 if(s.storyIds?.length)journeyReader.queue(s.storyIds);
 const journey=journeyStatus(db,s.language||'en',s.testId||'');
 const gained=isRecallMode(s.mode)?journey.distance-(s.journeyStart||0):0;
 const quiz=s.mode==='choice',cards=s.mode==='cards';
 $('summaryjourney').textContent=gained>0?'+'+gained+(gained===1?' Lernschritt · Reise ansehen':' Lernschritte · Reise ansehen'):'Meine Reise ansehen';
 const correct=s.mastery?s.items.length:s.results.filter(r=>r.correct).length;
 const perfect=s.mastery?s.mastery.mistakes===0:correct===s.items.length;
 renderSummaryFeedback(s);
 $('summarytext').textContent=cards
  ?`${correct} von ${s.items.length} als gewusst markiert · ${s.stars} Lernpunkte. Für deinen Lernstand zählen Tippen und Diktieren.`
  :quiz
  ?`${correct} von ${s.items.length} richtig zugeordnet · ${s.stars} Lernpunkte. Für den Schreibstand tippst du die Wörter aus dem Kopf.`
  :s.mastery
  ?`${correct} von ${s.items.length} Testwörtern bestätigt · ${s.mastery.attempts} Antworten · ${s.stars} Lernpunkte.`
  :`${correct} von ${s.items.length} richtig · ${s.stars} Lernpunkte. ${perfect?'Zeit für eine Pause oder die nächste Runde.':'Schwierige Wörter kommen früher wieder.'}`;
 $('summarymistakes').replaceChildren(...s.results.filter(r=>!r.correct).map(r=>el('p',(db.words.find(w=>w.id===r.id)?.[r.from]||'')+' → '+r.expected)));
 show('summaryrecall',(quiz||cards)&&!s.challenge);
 $('summaryrecall').textContent=assessmentProfile(s.assessment).activity==='dictate'?'Jetzt diktieren':'Jetzt tippen';
 show('retrymistakes',correct<s.items.length);show('sharechallenge',!s.mastery&&canShareRound(s));show('challengecomparison',!!s.challenge);
 window.scrollTo({top:0});celebrate(s.stars,db.preferences,{complete:true,perfect});
};
$('pause').onclick=()=>{stopSpeech();setScreen('home');renderHome();};$('anotherround').onclick=()=>{setScreen('home');renderHome();};$('retrymistakes').onclick=()=>startRound(lastRound.results.filter(r=>!r.correct).map(r=>r.id),lastRound.mode);
function renderWords(){wordCollection.render();}
$('learnselection').onclick=()=>{
 if(db.session){
  toast('Deine offene Runde kannst du fortsetzen oder beenden.');
 }else if($('wordtest').value||$('wordimport').value||$('wordduplicates').checked||$('wordsearch').value.trim()){
  const words=roundWords(wordCollection.visibleWords(),{...db.settings,lesson:'',focus:'all'});
  if(!words.length)return toast('Deine Auswahl enthält keine Wörter.');
  db.settings.target=$('wordtest').value?'test':'everyday';
  db.settings.testId=$('wordtest').value;
  return startRound(words.map(word=>word.id));
 }else{
  db.settings.target='everyday';
  db.settings.topic=$('wordtopic').value;
  db.settings.lesson=$('filter').value;
  db.settings.focus='all';
  persist();
 }
 setScreen('home');
 navigate('learn');
};
let editorEducation=null,editorGeneration=0,wordBusy=false;

function openWordInfo(id){
 const word=db.words.find(w=>w.id===id);
 if(!word)return;
 const dialog=el('dialog',undefined,'word-info-dialog'),heading=el('div',undefined,'dialog-heading');
 const title=el('h2',word.en+' · '+word.de),close=el('button','Schließen','text-button'),content=el('div');
 title.id='wordinfotitle';dialog.setAttribute('aria-labelledby',title.id);
 heading.append(title,close);dialog.append(heading);
 const language=word.language||'en',pair=el('div',undefined,'word-audio-pair');
 pair.append(audioAction(speak,primaryEnglish(word.en),language,{label:languageName(language)+' anhören'}),
  audioAction(speak,word.de,'de',{label:'Deutsch anhören'}));
 dialog.append(pair);
 if(word.context){
  dialog.append(el('blockquote',word.context,'book-example'));
  dialog.append(audioAction(speak,word.context,language,{label:'Kontext anhören'}));
 }

 dialog.append(content);document.body.append(dialog);
 close.onclick=()=>dialog.close();dialog.onclose=()=>{pronunciation.stop();dialog.remove();};dialog.showModal();
 if(!db.preferences.explanations)return;
 if(word.education){
  renderEducation(content,word.education,language,speak);
  refreshFrenchEducation(content,word);
  return;
 }
 const info=word.language==='fr'?null:wisdom[normalize(primaryEnglish(word.en)).replace(/^to /,'')];
 if(info)content.append(el('p',info[1]),el('blockquote',info[2]),audioAction(speak,info[2],language,{label:'Beispiel anhören'}));
 else content.append(el('p','Für dieses Wort gibt es noch keine Lernkarte.','hint'));
}

function editorLanguage(){return db.words.find(w=>w.id===editing)?.language||db.settings.language;}
function editWord(id=null){
 editorGeneration++;editing=id;
 const w=db.words.find(w=>w.id===id),language=editorLanguage(),educationPreview=$('editeducation');
 editorEducation=w?.education||null;
 $('worddetails').open=!!w||!aiEnabled();
 educationPreview.replaceChildren();
 if(editorEducation&&db.preferences.explanations)renderEducation(educationPreview,editorEducation,language,speak);
 const name=languageName(language);
 $('editforeignlabel').textContent=name;
 $('aliasforeignlabel').textContent=name+' – weitere richtige Antworten';
 $('saveword').textContent=w?'Änderungen speichern':'Wort aufnehmen';
 $('quickwordhint').textContent=!aiEnabled()?'Gib das Wort und seine deutsche Übersetzung ein.':store.user?(db.preferences.explanations?'Ein Wort genügt. Übersetzung, Thema und Lernkarte werden mit KI ergänzt.':'Ein Wort genügt. Übersetzung und Thema werden mit KI ergänzt.'):'Mit Anmeldung ergänzt die KI dein Wort. Ohne Anmeldung kannst du die Übersetzung unter Details eintragen.';
 $('worddialogtitle').textContent=w?'Wort bearbeiten':'Wort hinzufügen';
 $('editen').value=w?.en||'';
 $('editde').value=w?.de||'';
 $('edittopic').value=w?.topic||'';
 $('editcontext').value=w?.context||'';
 $('editlesson').value=w?.lesson||$('filter').value||'Meine Vokabeln';
 $('aliasen').value=w?.aliases?.en?.join('; ')||'';
 $('aliasde').value=w?.aliases?.de?.join('; ')||'';
 $('worderror').textContent='';
 wordLinks($('editlinks'),w?.en||'',language);
 $('worddialog').showModal();
 if(editorEducation&&db.preferences.explanations)refreshFrenchEducation(educationPreview,w,info=>{editorEducation=info;});
}
$('editen').addEventListener('input',()=>{editorEducation=null;$('editeducation').replaceChildren();wordLinks($('editlinks'),$('editen').value,editorLanguage());});$('editde').addEventListener('input',()=>{editorEducation=null;$('editeducation').replaceChildren();});$('addword').onclick=()=>editWord();document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
for(const id of ['worddialog','chapterreader'])$(id).addEventListener('close',()=>pronunciation.stop());
async function completeEditor(){
 const generation=editorGeneration,word=$('editen').value.trim(),meaning=$('editde').value.trim(),language=editorLanguage(),owner=lastUserId;if(!word)throw Error('Gib zuerst ein Wort ein.');
 $('worderror').textContent=db.preferences.explanations?'Übersetzung und Lernkarte werden ergänzt …':'Übersetzung wird ergänzt …';
 const info=await fetchEducation(word,language,meaning);
 if(generation!==editorGeneration||owner!==lastUserId||language!==editorLanguage()||!$('worddialog').open||$('editen').value.trim()!==word||$('editde').value.trim()!==meaning)throw Error('Die Eingabe hat sich geändert. Bitte erneut speichern.');
 if(!meaning)$('editde').value=info.translation;if(!$('edittopic').value.trim())$('edittopic').value=info.topic;editorEducation=info;
 if(db.preferences.explanations)renderEducation($('editeducation'),info,language,speak);
 $('worderror').textContent='';return info;
}
$('enrichword').onclick=async()=>{if(wordBusy)return;wordBusy=true;$('enrichword').disabled=true;$('saveword').disabled=true;try{await completeEditor();$('worddetails').open=true;}catch(error){$('worderror').textContent=error.message;$('worddetails').open=true;}finally{wordBusy=false;$('enrichword').disabled=false;$('saveword').disabled=false;}};
$('wordform').onsubmit=async e=>{e.preventDefault();if(wordBusy)return;let en=$('editen').value.trim(),de=$('editde').value.trim();const lesson=$('editlesson').value.trim()||'Meine Vokabeln';if(!en)return;
 const generation=editorGeneration,owner=lastUserId;if(!de&&!aiEnabled()){$('worderror').textContent='Gib bitte die deutsche Übersetzung ein.';$('editde').focus();return;}
 if(!de){wordBusy=true;$('saveword').disabled=true;try{await completeEditor();de=$('editde').value.trim();}catch(error){$('worderror').textContent=error.message;$('worddetails').open=true;$('editde').focus();return;}finally{wordBusy=false;$('saveword').disabled=false;}}if(generation!==editorGeneration||owner!==lastUserId)return;
 const language=editorLanguage();
 if(db.words.some(w=>w.id!==editing&&(w.language||'en')===language&&pairKey(w.en,w.de)===pairKey(en,de))){$('worderror').textContent='Dieses Wortpaar steht bereits in deiner Sammlung. Du findest es über die Wortsuche.';return;}
 const w=db.words.find(w=>w.id===editing)||newWord(en,de,lesson,language);const original=editing?JSON.stringify(w):'';if(w.en!==en||w.de!==de){w.education=null;clearWordRecall(db,w);}
 const context=$('editcontext').value.trim();if(context)w.context=context;else delete w.context;
 Object.assign(w,{en,de,lesson,topic:$('edittopic').value.trim(),aliases:{en:$('aliasen').value.split(';').map(s=>s.trim()).filter(Boolean),de:$('aliasde').value.split(';').map(s=>s.trim()).filter(Boolean)}});
 if(editorEducation)w.education=editorEducation;if(!editing)db.words.push(w);else if(JSON.stringify(w)!==original)retainWords(db,[w.id]);persist();$('worddialog').close();render();if(!w.education&&store.user&&aiEnabled())enrichSavedWord(w).then(()=>{if(page==='words')renderWords();}).catch(()=>{});
};
async function enrichSavedWord(word){
 if(hasCurrentEducation(word))return word.education;
 const owner=lastUserId,wordId=word.id,term=word.en,meaning=word.de,language=word.language||'en';
 const info=await fetchEducation(term,language,meaning);const currentWord=db.words.find(w=>w.id===wordId);
 if(owner!==lastUserId||!currentWord||currentWord.en!==term||currentWord.de!==meaning||(currentWord.language||'en')!==language)return null;
 if(hasCurrentEducation(currentWord))return currentWord.education;
 currentWord.education=info;if(!currentWord.topic)currentWord.topic=info.topic;persist();return info;
}
function refreshFrenchEducation(container,word,onUpdate){
 if(word.language!=='fr'||hasCurrentEducation(word)||!store.user||!aiEnabled())return;
 const status=el('p','Mise à jour de la fiche …','hint');
 status.lang='fr';status.setAttribute('role','status');container.append(status);
 enrichSavedWord(word).then(info=>{
  if(!status.isConnected)return;
  if(!info){status.remove();return;}
  renderEducation(container,info,word.language,speak);
  onUpdate?.(info);
 }).catch(()=>{
  if(status.isConnected)status.textContent='La fiche n’a pas pu être actualisée pour le moment.';
 });
}
function showWordEducation(c){
 const container=$('educationblock'),word=db.words.find(w=>w.id===c.w.id);
 container.replaceChildren();
 if(!word?.education||word.language!==c.w.language||word.en!==c.w.en||word.de!==c.w.de)return;
 renderEducation(container,word.education,word.language||'en',speak);
 refreshFrenchEducation(container,word);
 show('wisdomtip',false);show('wisdomexample',false);show('wisdomlisten',false);
}
document.querySelectorAll('[data-learn-target]').forEach(b=>b.onclick=()=>{if(db.session)return;db.settings.target=b.dataset.learnTarget;db.settings.topic='';if(db.settings.target==='test'&&!languageTests().some(t=>t.id===db.settings.testId))db.settings.testId=languageTests()[0]?.id||'';if(b.dataset.learnTarget==='everyday')db.settings.lesson='';db.settings.focus='due';const test=selectedTest();if(test)selectTest(test);persist();renderHome();});
function renderTestLibrary(){
 const list=$('testlibrary');
 list.replaceChildren();
 const tests=languageTests();
 if(!tests.length){list.append(el('p','Für '+languageName(db.settings.language)+' hast du noch keine Tests.','hint'));return;}
 for(const test of tests){
  const card=el('div',undefined,'test-library-card');
  const title=el('strong',test.name);
  const detail=el('p',testRecallCount(test)+' von '+test.wordIds.length+' aus dem Kopf'+(test.date?' · '+new Date(test.date+'T12:00:00').toLocaleDateString('de'):''));
  const controls=el('div',undefined,'test-library-actions');
  const practise=el('button',undefined,'secondary compact');
  practise.append(uiIcon('play'),'Zum Üben');
  practise.type='button';practise.disabled=!!db.session||!test.wordIds.length;
  practise.setAttribute('aria-label',test.name+' zum Üben auswählen');
  practise.onclick=()=>{
   selectTest(test);
   persist();setScreen('home');navigate('learn');
  };
  const edit=el('button',undefined,'text-button');
  edit.append(uiIcon('edit'),'Bearbeiten');
  edit.type='button';edit.setAttribute('aria-label',test.name+' bearbeiten');edit.dataset.menuDismiss='';
  edit.onclick=()=>openTest(test.id);
  const share=el('button',undefined,'text-button');
  share.append(uiIcon('share'),'Testlink');
  share.type='button';share.disabled=!test.wordIds.length;
  share.setAttribute('aria-label','Testlink für '+test.name);
  share.dataset.menuDismiss='';
  share.onclick=()=>testSharing.openManager(test.id);
  const print=el('button',undefined,'text-button');
  print.append(uiIcon('print'),'Drucken');
  print.type='button';print.disabled=!test.wordIds.length;
  print.setAttribute('aria-label',test.name+' drucken');
  print.dataset.menuDismiss='';
  print.onclick=()=>printExport.open({title:test.name,language:test.language,words:testWords(test)});
  controls.append(practise,edit,share,print);card.append(title,detail,controls);list.append(card);
 }
}
$('librarynewtest').onclick=()=>openTest();
function openTest(id=null,seed=[]){editingTest=id;const test=db.tests.find(t=>t.id===id);selectedTestWords=new Set(test?.wordIds||seed);$('testdialogtitle').textContent=test?'Vokabeltest bearbeiten':'Vokabeltest anlegen';$('testname').value=test?.name||'';$('testdate').value=test?.date||'';const profile=assessmentProfile(test?.profile);
 $('testdirection').options[0].textContent=directionLabel('de',db.settings.language);
 $('testdirection').options[1].textContent=directionLabel('en',db.settings.language);
 $('testactivity').options[2].hidden=db.settings.language!=='en';
 $('testactivity').value=profile.activity;$('testdirection').value=profile.direction;
 $('testspelling').value=profile.spelling;renderTestProfile();$('testsearch').value='';$('testonlyselected').checked=!!test;show('testmembersfilter',!!test);options($('testlesson'),'');topicOptions($('testtopic'),'');$('testerror').textContent='';show('deletetest',!!test);renderTestWords();$('testdialog').showModal();}
function testVisibleWords(){const q=normalize($('testsearch').value),lesson=$('testlesson').value,topic=$('testtopic').value;return languageWords().filter(w=>(!$('testonlyselected').checked||selectedTestWords.has(w.id))&&(!lesson||w.lesson===lesson)&&(!topic||w.topic===topic)&&(!q||normalize(w.en+' '+w.de).includes(q)));}
function updateTestCount(){$('testselectedcount').textContent=selectedTestWords.size+' Wörter ausgewählt';}
function renderTestWords(){updateTestCount();const list=$('testwordlist');list.replaceChildren();const words=testVisibleWords();if(!words.length)list.append(el('p',db.words.length?'Keine passenden Wörter. Ändere den Filter.':'Füge zunächst unter „Hinzufügen“ deine Vokabeln ein.','empty-state'));for(const w of words){const label=el('label',undefined,'test-word'),check=el('input');check.type='checkbox';check.checked=selectedTestWords.has(w.id);check.onchange=()=>{if(check.checked)selectedTestWords.add(w.id);else selectedTestWords.delete(w.id);updateTestCount();};const terms=el('span'),en=el('strong',w.en),de=el('span',w.de);terms.append(en,de,el('small',w.lesson+(w.topic?' · '+w.topic:'')));label.append(check,terms);list.append(label);}}
$('newtest').onclick=()=>openTest();$('edittest').onclick=()=>openTest(db.settings.testId);$('testsearch').oninput=renderTestWords;$('testonlyselected').onchange=renderTestWords;$('testlesson').onchange=renderTestWords;$('testtopic').onchange=renderTestWords;$('selecttestwords').onclick=()=>{for(const w of testVisibleWords())selectedTestWords.add(w.id);renderTestWords();};$('cleartestwords').onclick=()=>{for(const w of testVisibleWords())selectedTestWords.delete(w.id);renderTestWords();};
$('testfromlesson').onclick=()=>{openTest(null,wordCollection.visibleWords().map(word=>word.id));$('testname').value=$('filter').value||'Mein Vokabeltest';};
function editorProfile(){return assessmentProfile({direction:$('testdirection').value,spelling:$('testspelling').value,activity:$('testactivity').value});}
function renderTestProfile(){
 const profile=editorProfile();
 $('testdirection').disabled=profile.activity==='forms';
 $('testdirection').value=profile.direction;
 $('testprofilehint').textContent=profile.spelling==='strict'
  ?profile.activity==='dictate'
   ?'Beim Diktieren zählen Groß- und Kleinschreibung und Satzzeichen am Ende nicht als Fehler.'
   :'Die Schreibweise auf der Karte gilt. Anerkannte Alternativen kannst du beim Wort hinterlegen.'
  :'Geläufige Varianten wie colour und color gelten. Der Test zeigt die Schreibweise auf der Karte.';
}
$('testactivity').onchange=$('testspelling').onchange=renderTestProfile;
$('testform').onsubmit=e=>{e.preventDefault();const name=$('testname').value.trim();if(!name||!selectedTestWords.size){$('testerror').textContent='Name und mindestens ein Wort fehlen.';return;}if(!editingTest&&db.tests.length>=100){$('testerror').textContent='Du hast bereits 100 Tests gespeichert. Entferne einen nicht mehr benötigten Test.';return;}const profile=editorProfile();
 if(profile.activity==='forms'&&db.words.some(word=>selectedTestWords.has(word.id)&&verbForms(word).length!==3)){
  $('testerror').textContent='Für diese Aufgabe brauchen alle gewählten Wörter drei Stammformen.';return;
 }
 const test=db.tests.find(t=>t.id===editingTest)||{id:crypto.randomUUID()};if(editingTest){
 if(assessmentKey(profile)!==assessmentKey(test.profile)){
  test.recalledWordIds=[...new Set([...(test.recalledWordIds||[]),...Object.keys(test.proof||{})])];
  test.proof={};
  retainTest(db,test.id);
 }
 const removed=test.wordIds.filter(id=>!selectedTestWords.has(id));
 if(removed.length)removeTestWords(db,test,removed);
 if(test.name!==name||test.date!==$('testdate').value||test.wordIds.length!==selectedTestWords.size)retainTest(db,test.id);
}
Object.assign(test,{name,language:db.settings.language,date:$('testdate').value,profile,wordIds:[...selectedTestWords]});if(!editingTest)db.tests.push(test);if(!db.session)selectTest(test);persist();$('testdialog').close();render();setScreen('home');navigate('learn');if(db.session)toast('Test gespeichert. Deine offene Runde bleibt erhalten.');};
$('deletetest').onclick=async()=>{
 const test=db.tests.find(t=>t.id===editingTest),owner=lastUserId;
 if(!test||!await decision('Test löschen?',`„${test.name}“ wird aus deiner Testliste entfernt. Die Vokabeln bleiben in deiner Sammlung.`,'Test löschen','Behalten')||owner!==lastUserId)return;
 const index=db.tests.findIndex(t=>t.id===test.id);
 if(index<0)return;
 const [removed]=db.tests.splice(index,1);
 const links=db.imports.filter(entry=>entry.testId===removed.id).map(({id,linkedIds,createdTest})=>({id,linkedIds,createdTest}));
 for(const entry of db.imports)if(entry.testId===removed.id)Object.assign(entry,{testId:'',linkedIds:[],createdTest:false});
 const selected=db.settings.testId===removed.id;
 if(selected)db.settings.testId=languageTests()[0]?.id||'';
 const fallback=db.settings.testId;
 persist();$('testdialog').close();render();
 toast('Test gelöscht.',()=>{
  if(db.tests.some(t=>t.id===removed.id))return;
  const existing=new Set(db.words.map(word=>word.id));
  removed.wordIds=removed.wordIds.filter(id=>existing.has(id));
  db.tests.splice(index,0,removed);
  for(const link of links){
   const entry=db.imports.find(row=>row.id===link.id);
   if(entry&&!entry.testId)Object.assign(entry,{testId:removed.id,linkedIds:link.linkedIds.filter(id=>existing.has(id)),createdTest:link.createdTest});
  }
  if(selected&&db.settings.testId===fallback&&db.settings.language===removed.language)db.settings.testId=removed.id;
  persist();render();
 });
};
$('save').addEventListener('click',()=>{
 if(!wordImport.hasReview())return;
 const pairs=wordImport.getPairs();
 if(!pairs.length)return;
 $('saveerror').textContent='';
 if(pairs.length>MAX_IMPORT_PAIRS){
  $('saveerror').textContent='Wähle bis zu '+MAX_IMPORT_PAIRS.toLocaleString('de-DE')+' Wortpaare aus.';
  return;
 }
 if(pairs.some(pair=>pair.slice(0,2).some(term=>term.length>500))){
  $('saveerror').textContent='Mindestens ein Wortpaar ist zu lang. Kürze die Felder auf höchstens 500 Zeichen.';
  return;
 }
 if(db.imports.length>=500){
  $('saveerror').textContent='Der Importverlauf enthält 500 Einträge. Mach einen älteren, nicht mehr benötigten Import rückgängig, um Platz zu schaffen.';
  return;
 }
 const matches=matchIndex(db.words,db.settings.language);
 const newKeys=new Set(pairs.filter(([en,de])=>matches.find(en,de).type!=='exact').map(([en,de])=>pairKey(en,de)));
 if(db.words.length+newKeys.size>MAX_IMPORT_PAIRS){
  $('saveerror').textContent='Deine Sammlung kann höchstens 10.000 Wörter enthalten. Entferne zuerst Wörter, die du nicht mehr brauchst.';
  return;
 }
 const lesson=$('lesson').value.trim()||'Meine Vokabeln';
 const targetTest=$('importtest').value;
 const newTest=targetTest==='__new__'?{name:$('importtestname').value.trim(),date:$('importtestdate').value}:null;
 if(newTest&&!newTest.name){
  $('saveerror').textContent='Gib deinem neuen Vokabeltest bitte einen Namen.';
  $('importtestname').focus();
  return;
 }
 if(newTest&&db.tests.length>=100){
  $('saveerror').textContent='Du hast bereits 100 Tests. Bitte wähle einen vorhandenen Test.';
  return;
 }
 const test=db.tests.find(t=>t.id===targetTest);
 if(targetTest&&!test&&!newTest){
  $('saveerror').textContent='Dieser Test ist nicht mehr vorhanden. Bitte wähle erneut.';
  return;
 }
 const source=wordImport.source();
 const name=($('importname').value.trim()||source.name||
  (lesson==='Meine Vokabeln'?'Textimport vom '+new Date().toLocaleDateString('de-DE'):lesson)).slice(0,120);
 const result=saveWordImport(db,pairs,{name,source:source.type,lesson,topic:$('importtopic').value.trim(),test,newTest});
 if(result.test&&!result.test.profile){result.test.profile=assessmentProfile();result.test.proof={};}
 if(store.user&&aiEnabled())result.entry.cardJob=true;
 wordImport.saveComplete();
 persist();
 render();
 if(result.test){
  $('importtest').value=result.test.id;
  show('importnewtest',false);
  $('importtestname').value='';
  $('importtestdate').value='';
  renderImportTarget();
 }
 $('saved').textContent=result.added+' neue Wörter gespeichert.'+
  (result.duplicates?' '+result.duplicates+(result.duplicates===1?' Dublette':' Dubletten')+' wiederverwendet.':'')+
  (result.test?' '+result.entry.wordIds.length+' Wörter für „'+result.test.name+'“ verfügbar.':'');
 lastLesson=lesson;
 lastImportTestId=result.test?.id||'';
 $('learnimported').querySelector('span').textContent=result.test?'Test üben':'Wörter üben';
 $('learnimported').dataset.importId=result.entry.id;
 show('learnimported',true);
 showImportCards(result.entry);
});
const importCardJobs=new Set();
function importCardProgress(entry){
 if(!store.user||!aiEnabled())return null;
 const ids=new Set(entry.wordIds);
 const words=db.words.filter(word=>ids.has(word.id));
 const missing=words.filter(word=>!hasCurrentEducation(word));
 return {total:words.length,ready:words.length-missing.length,missing};
}
async function prepareImportCards(entry,update=()=>{}){
 const owner=store.user?.id,key=owner+'|'+entry.id;
 const status=importCardProgress(entry);
 if(!status)return;
 if(importCardJobs.has(key)){update({...status,busy:false,message:'Lernkarten werden bereits erstellt.'});return;}
 importCardJobs.add(key);
 const active=()=>store.user?.id===owner&&db.imports.some(row=>row.id===entry.id);
 let error='';
 try{
  update({...status,busy:true});
  for(let position=0;position<status.missing.length;position+=CARD_IMPORT_BATCH*IMPORT_CONCURRENCY){
   if(!active())return;
   const wave=[];
   for(let offset=0;offset<IMPORT_CONCURRENCY;offset++){
    const start=position+offset*CARD_IMPORT_BATCH;
    const words=status.missing.slice(start,start+CARD_IMPORT_BATCH);
    if(words.length)wave.push(words.map(word=>({id:word.id,word:word.en,meaning:word.de})));
   }
   const outcomes=await Promise.allSettled(wave.map(words=>fetchImportCards(
    words.map(({word,meaning})=>({word,meaning})),entry.language)));
   if(!active())return;
   const currentWords=new Map(db.words.map(word=>[word.id,word]));
   let changed=false, failure;
   for(const [batch,result] of outcomes.entries()){
    if(result.status==='rejected'){failure ||= result.reason;continue;}
    for(const {index,education} of result.value){
     const expected=wave[batch][index];
     const word=currentWords.get(expected?.id);
     if(!education||!word||word.en!==expected.word||word.de!==expected.meaning||
      (word.language||'en')!==entry.language||hasCurrentEducation(word))continue;
     word.education=education;
     if(!word.topic)word.topic=education.topic;
     changed=true;
    }
   }
   if(changed)persist();
   update({...importCardProgress(entry),busy:true});
   if(failure)throw failure;
  }
 }catch(problem){error=problem.message;}
 finally{
  importCardJobs.delete(key);
  if(active()){
   const latest=db.imports.find(row=>row.id===entry.id),progress=importCardProgress(latest);
   if(!progress.missing.length&&latest.cardJob){delete latest.cardJob;persist();}
   update({...progress,busy:false,message:error});
  }
 }
 return !error;
}
let resumingCards=false;
async function resumeImportCards(){
 if(resumingCards||!store.verified||!store.user||!aiEnabled()||document.hidden)return;
 resumingCards=true;
 try{
  const owner=store.user.id;
  for(const entry of db.imports.filter(item=>item.cardJob)){
   if(owner!==store.user?.id||document.hidden)break;
   if(importCardJobs.has(owner+'|'+entry.id))continue;
   const ok=await prepareImportCards(entry,progress=>{
    const status=$('importcardstatus');
    if($('importcards').dataset.entry===entry.id){
     status.textContent=progress.ready+' von '+progress.total+' Lernkarten fertig.'+(progress.message?' '+progress.message:'');
     $('importcardprogress').max=progress.total||1;
     $('importcardprogress').value=progress.ready;
     show('retryimportcards',!progress.busy&&!!progress.missing.length);
    }
    if(!progress.busy&&$('importhistorydialog').open)wordCollection.render();
   });
   if(!ok)break;
  }
 }finally{resumingCards=false;}
}
function showImportCards(entry){
 const status=importCardProgress(entry);
 show('importcards',!!status?.total);
 if(!status?.total)return;
 const button=$('retryimportcards');
 const update=progress=>{
  if($('importcards').dataset.entry!==entry.id)return;
  $('importcardprogress').max=progress.total||1;
  $('importcardprogress').value=progress.ready;
  $('importcardstatus').textContent=progress.ready+' von '+progress.total+' Lernkarten fertig.'+
   (progress.message?' '+progress.message:progress.busy?' Weitere Karten werden im Hintergrund erstellt.':'');
  show('retryimportcards',!progress.busy&&!!progress.missing.length);
 };
 $('importcards').dataset.entry=entry.id;
 button.onclick=()=>prepareImportCards(entry,update);
 if(status.missing.length)prepareImportCards(entry,update);
 else update({...status,busy:false});
}
function renderImportTarget(){
 const target=$('importtest');
 const creating=target.value==='__new__';
 show('importnewtest',creating);

}
$('importtest').onchange=()=>{
 renderImportTarget();
 if($('importtest').value==='__new__')$('importtestname').focus();
};
$('learnimported').onclick=()=>{
 if(db.session){setScreen('home');navigate('learn');return;}
 const entry=db.imports.find(row=>row.id===$('learnimported').dataset.importId);
 const test=db.tests.find(row=>row.id===lastImportTestId);
 if(test&&test.language===db.settings.language){
  selectTest(test);
  persist();
  setScreen('home');
  navigate('learn');
 }else{
  const ids=new Set(entry?.wordIds);
  const words=roundWords(languageWords().filter(word=>ids.has(word.id)),{...db.settings,lesson:'',focus:'all'});
  if(!words.length)return toast('In diesem Import sind keine Wörter mehr vorhanden.');
  db.settings.target='everyday';
  db.settings.lesson=lastLesson;
  startRound(words.map(word=>word.id));
 }
};
function downloadBackup(state,filename){const content=JSON.stringify(state);if(androidApp){androidApp.saveBackup(filename,content);return;}const blob=new Blob([content],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}$('export').onclick=()=>downloadBackup(db,'vocapybara-'+localDay()+'.json');
$('restore').onchange=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;menu.close();try{if(f.size>1250000)throw Error('Bitte eine Sicherung unter 1,25 MB wählen.');const next=migrateDatabase(JSON.parse(await f.text()));if(await decision('Sicherung laden?',`Die Sicherung enthält ${next.words.length} Wörter. Sie ersetzt deinen aktuellen Lernstand${store.user?' auch im Konto':''}. Lade bei Bedarf vorher eine Sicherung herunter.`,'Sicherung übernehmen','Abbrechen')){db=next;persist();setScreen('home');render();toast('Deine Sicherung wurde geladen.');}}catch(err){toast(err.message||'Die Sicherung konnte nicht gelesen werden.');}};
const displayPreferences=[['prefexplanations','explanations'],['prefsayings','sayings'],['prefrewardsayings','rewardSayings']];
function renderDisplayPreferences(){
 for(const [id,key] of displayPreferences)$(id).checked=db.preferences[key];
 const sayings=db.preferences.sayings;
 const title=$('learn-title');
 if(sayings&&!title.firstElementChild)title.replaceChildren('LEVEL',el('span','UP!'));
 if(!sayings&&title.firstElementChild)title.textContent='Lernen';
 document.title=sayings?'Vocapybara — Deine Wörter. Dein Tempo.':'Vocapybara';
 show('learn-tagline',sayings);
 $('enrichword').textContent=db.preferences.explanations?'Lernkarte automatisch ergänzen':'Übersetzung und Thema ergänzen';
 if(screen==='summary'&&summaryRound)renderSummaryFeedback(summaryRound);
}
function renderAccount(){
 if(!store)return;
 for(const [id,key] of [['prefmotion','motion'],['prefhaptics','haptics'],['prefsound','sound'],['prefquiet','quiet']])$(id).checked=db.preferences[key];
 const user=store.user;
 $('voicepreference').value=user&&aiEnabled()?getVoicePreference():'device';
 $('voiceeligibility').textContent=user&&aiEnabled()?'Die KI-Stimme liest online. Ohne Netz übernimmt die Gerätestimme.':
  androidApp?'Dieses Gerät nutzt eine installierte Android-Stimme.':'Vorlesen erfolgt über deinen Browser.';
 $('voicepreference').disabled=!user||!aiEnabled();
 $('installvoices').hidden=!androidApp?.installVoices;
 $('accountlabel').textContent=user?(user.name?.split(' ')[0]||'Mein Konto'):(androidApp?'Konto verbinden':'Anmelden');
 const box=$('accountcontent');box.replaceChildren();
 if(user){
  box.append(el('strong',user.name||(androidApp?'Lernkonto verbunden':'Dein ChatGPT-Konto')));
  if(!androidApp){
   if(user.email)box.append(el('p',user.email));
   const link=el('a','Abmelden','text-button');link.href='/signout-with-chatgpt?return_to=%2F';link.target='_top';box.append(link);
  }
 }else if(!androidApp){
  box.append(el('p','Melde dich an, um auf mehreren Geräten weiterzulernen.'));
  const link=el('a','Mit ChatGPT anmelden','primary');link.href='/signin-with-chatgpt?return_to=%2F%23learn';link.target='_top';box.append(link);
 }
 if(user||androidApp)renderDeviceOptions(box,{
  user,refresh:()=>store.refresh(),decide:decision,disconnect:()=>store.disconnectThisDevice(),
  beforeDisconnect:async()=>{
   await store.flush();
   if(store.dirty)throw Error('Synchronisiere zuerst deine Änderungen.');
  }
 });
 const recovery=store.conflictBackup();
 if(recovery?.state){
  const details=el('details');details.append(el('summary','Sicherung des letzten Abgleichs'));
  const save=(label,state,kind)=>{
   const button=el('button',label,'text-button');button.type='button';
   button.onclick=()=>downloadBackup(state,'vocapybara-abgleich-'+kind+'-'+localDay()+'.json');
   details.append(button);
  };
  save('Gerätestand sichern',recovery.state,'geraet');
  if(recovery.remote)save('Kontostand sichern',recovery.remote,'konto');
  box.append(details);
 }
 show('syncnow',!!user||syncMessage.includes('Kontostatus'));$('syncstatus').textContent=syncMessage;
}

for(const [id,key] of [['prefmotion','motion'],['prefhaptics','haptics'],['prefsound','sound'],['prefquiet','quiet']])$(id).onchange=()=>{db.preferences[key]=$(id).checked;applyEffects(db.preferences);persist();if(key==='sound'&&db.preferences.sound)celebrate(0,{...db.preferences,haptics:false,motion:false},{preview:true});};
for(const [id,key] of displayPreferences)$(id).onchange=()=>{
 db.preferences[key]=$(id).checked;
 persist();
 renderDisplayPreferences();
 if(screen==='session'&&db.session&&roundAnswer(db.session))renderQuestion();
};
$('voicepreference').onchange=()=>{
 try{localStorage.setItem(voicePreference,$('voicepreference').value);}catch{}
 pronunciation.stop();
};
for(const button of document.querySelectorAll('[data-voice-sample]')){
 const language=button.dataset.voiceSample;
 button.onclick=()=>speak(voicePreview(language),language,button);
}
$('installvoices').onclick=()=>androidApp?.installVoices();
$('previeweffects').onclick=()=>{$('accountdialog').close();celebrate(0,db.preferences,{demo:true});};
if(androidApp?.openPermissionSettings){
 show('apppermissions');
 $('apppermissions').onclick=()=>androidApp.openPermissionSettings();
}
$('accountbutton').onclick=()=>{menu.close();renderAccount();$('accountdialog').showModal();};$('syncnow').onclick=async()=>{await store.refresh();await store.flush();};
$('sharelast').onclick=()=>$('sharechallenge').click();
$('sharechallenge').onclick=()=>{if(!canShareRound(lastRound))return;show('sharesignin',!store.user);show('createchallenge',!!store.user);show('sharelinkbox',false);$('sharestatus').textContent='';$('createchallenge').disabled=false;const correct=lastRound.results.filter(r=>r.correct).length;$('sharesummary').textContent=`${correct} von ${lastRound.items.length} richtig · ${modes[lastRound.mode]}. Fordere jemanden mit genau dieser Runde heraus.`;$('sharedialog').showModal();};
$('createchallenge').onclick=async()=>{if(!canShareRound(lastRound))return;const round=structuredClone(lastRound),nickname=$('sharenickname').value.trim()||'Lernbuddy';const items=round.items.map(item=>{const w=db.words.find(w=>w.id===item.id);const en=w&&round.assessment?.activity==='forms'&&round.mode!=='choice'?verbForms(w).join(' – '):w?.en;return w?{language:w.language||'en',en,de:w.de,aliases:w.aliases,from:item.from,choices:item.choices||[]}:null;});if(items.some(w=>!w)){$('sharestatus').textContent='Ein Wort dieser Runde wurde inzwischen entfernt. Bitte eine neue Runde abschließen.';return;}$('createchallenge').disabled=true;$('sharestatus').textContent='Deine Challenge wird vorbereitet …';try{const response=await apiFetch('/api/challenges',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:round.testName||round.lesson||'Meine Vokabel-Challenge',nickname,items,mode:round.mode,assessment:round.assessment,correct:round.results.filter(r=>r.correct).length}),signal:AbortSignal.timeout(15000)});const data=await response.json();if(!response.ok)throw Error(data.message||'Die Challenge konnte nicht gespeichert werden.');if(!/^[a-f0-9]{32}$/.test(data.id))throw Error('Ungültiger Challenge-Link.');$('shareurl').value=publicOrigin+'/#challenge='+data.id;show('sharelinkbox');$('sharestatus').textContent='Bereit zum Teilen. Der Link ist 30 Tage gültig.';}catch(error){$('sharestatus').textContent=error.message||'Bitte später erneut versuchen.';$('createchallenge').disabled=false;}};
$('copychallenge').onclick=async()=>{try{await copyText($('shareurl').value);$('sharestatus').textContent='Link kopiert.';}catch{$('shareurl').focus();$('shareurl').select();$('sharestatus').textContent='Bitte den markierten Link kopieren.';}};
$('sendchallenge').onclick=async()=>{if(shareAvailable()){try{await shareLink({title:'Vocapybara Challenge',text:'Schaffst du meine Vokabelrunde?',url:$('shareurl').value});}catch(error){if(error.name!=='AbortError')$('sharestatus').textContent='Bitte den Link über „Link kopieren“ teilen.';}}else $('copychallenge').click();};
async function loadChallenge(id){show('challengebanner');$('challengebannertext').textContent='Challenge wird geladen …';$('openchallenge').disabled=true;try{const response=await apiFetch('/api/challenges/'+id,{cache:'no-store',signal:AbortSignal.timeout(10000)});const data=await response.json();if(!response.ok)throw Error(data.message||'Challenge nicht verfügbar.');incomingChallenge={id,...data.challenge};$('challengetitle').textContent=incomingChallenge.title;$('challengedescription').textContent=`${incomingChallenge.nickname} hat ${incomingChallenge.correct} von ${incomingChallenge.total} Wörtern geschafft. Deine Lernart: ${modes[incomingChallenge.mode]}.`;$('challengebannertext').textContent='Challenge von '+incomingChallenge.nickname;$('openchallenge').disabled=false;const link=androidOpenLink('challenge',id);if(link) $('openchallengeapp').href=link;show('openchallengeapp',!!link);if(!$('challengedialog').open)$('challengedialog').showModal();}catch(error){$('challengebannertext').textContent=error.message||'Challenge konnte nicht geladen werden.';}}
$('openchallenge').onclick=()=>{if(incomingChallenge)$('challengedialog').showModal();};
$('startchallenge').onclick=async()=>{if(!incomingChallenge)return;const incoming=incomingChallenge;if(db.session||sessionForLanguage(db,incoming.language||'en')){$('challengeerror').textContent='Du hast eine offene Runde. Beende sie oder wähle dort „Andere Runde vorbereiten“. Die Challenge bleibt hier für dich bereit.';return;}switchLearningLanguage(db,incoming.language||'en');renderLanguage();const items=incoming.items.map(item=>{let w=db.words.find(w=>(w.language||'en')===(item.language||'en')&&normalize(w.en)===normalize(item.en)&&normalize(w.de)===normalize(item.de));if(!w){w=newWord(item.en,item.de,'Challenge: '+incoming.title,item.language||'en');w.aliases=item.aliases;db.words.push(w);}return {id:w.id,from:item.from,choices:item.choices?.length?item.choices:undefined,challengeWord:{language:item.language||'en',en:item.en,de:item.de,aliases:item.aliases}};});db.settings.mode=incoming.mode;db.settings.target='everyday';db.settings.lesson='';db.settings.direction=incoming.items.every(item=>item.from===incoming.items[0].from)?incoming.items[0].from:'random';db.session={language:db.settings.language,journeyStart:journeyStatus(db).distance,items,results:[],index:0,mode:incoming.mode,assessment:incoming.assessment,lesson:'Challenge: '+incoming.title,testId:'',testName:incoming.title,stars:0,challenge:{id:incoming.id,nickname:incoming.nickname,correct:incoming.correct,title:incoming.title}};persist();$('challengedialog').close();show('challengebanner',false);setScreen('session');navigate('learn');renderQuestion();};
store=new AccountStore({onStatus(kind,message){syncMessage=message;$('syncstatus').textContent=message;$('syncnotice').textContent=['offline','error','conflict'].includes(kind)?message:'';show('syncnotice',['offline','error','conflict'].includes(kind));},onChange(state,user){if(lastUserId!==(user?.id||null)){printExport.close();testSharing?.close();journeyReader.reset();pronunciation.reset();document.querySelector('.word-info-dialog')?.close();editorGeneration++;resetEducation();stopSpeech();lastRound=null;summaryRound=null;editing=null;lastLesson='';lastImportTestId='';$('importtestname').value='';$('importtestdate').value='';$('importtest').value='';$('importtopic').value='';$('lesson').value='Meine Vokabeln';$('saved').textContent='';show('importnewtest',false);for(const id of ['worddialog','accountdialog','testdialog'])$(id).close();$('pairs').value='';$('wordsearch').value='';show('learnimported',false);wordCollection.reset();wordImport.reset();setScreen('home');}lastUserId=user?.id||null;db=applyAssessmentDefaults(state);lastRound=db.recentRound||null;undoAction=null;show('toast',false);if(screen==='session'&&!db.session)setScreen('home');render();},chooseInitial(guest){return decision('Dein Lernkonto einrichten',`${guest.words.length} Wörter sind auf diesem Gerät vorhanden. Möchtest du diese und deinen Lernfortschritt ins Konto übernehmen?`,'Wörter übernehmen','Mit leerem Konto starten');},chooseEntry({label,field,device,account}){
 return showSyncConflict(label,field,device,account);
}});
testSharing=initTestSharing({getDB:()=>db,getStore:()=>store,persist,render,toast,speak,stopSpeech:()=>pronunciation.stop(),activate(test){if(db.session){toast('Test gespeichert. Deine offene Runde bleibt erhalten.');return;}selectTest(test);persist();setScreen('home');render();navigate('learn');if(db.session)toast('Test gespeichert. Deine offene Runde bleibt erhalten.');}});
db=applyAssessmentDefaults(store.state);lastUserId=store.user?.id||null;render();navigate(incomingChallengeId?'learn':location.hash.slice(1)||'learn');store.refresh().finally(()=>{resumeImportCards();if(incomingTestShareId)testSharing.openShared(incomingTestShareId);else if(incomingChallengeId)loadChallenge(incomingChallengeId);else if(reopenShare&&lastRound)$('sharechallenge').click();else showFirstGuide();});
if(androidApp){
 show('openappinvite');
 $('openappinvite').onclick=()=>{
  $('appinviteurl').value='';$('appinviteerror').textContent='';
  $('appinvitedialog').showModal();
 };
 $('appinviteform').onsubmit=event=>{
  event.preventDefault();
  try{
   const url=new URL($('appinviteurl').value);
   const invite=/^#(test|challenge)=([a-f0-9]{32})$/.exec(url.hash);
   if(!invite||![publicOrigin,'https://nocapvocab.pixer.chatgpt.site'].includes(url.origin))throw Error();
   $('appinvitedialog').close();
   if(invite[1]==='test')testSharing.openShared(invite[2]);
   else loadChallenge(invite[2]);
  }catch{$('appinviteerror').textContent='Bitte einen gültigen Vocapybara-Link einfügen.';}
 };
}
if(androidApp){
 document.querySelectorAll('a[href^="/signin-with-chatgpt"]').forEach(link=>link.textContent='Konto verbinden');
 document.addEventListener('click',event=>{
  const link=event.target.closest('a[href^="/signin-with-chatgpt"]');
  if(!link)return;
  event.preventDefault();
  link.closest('dialog')?.close();
  $('accountbutton').click();
 });
}
if(androidApp)window.addEventListener('nocapvocab-resume',()=>store.refresh().then(resumeImportCards));
window.addEventListener('online',()=>store.refresh().then(()=>{
 resumeImportCards();if(page==='journey')showJourney();
}));window.addEventListener('focus',()=>{if(!document.querySelector('dialog[open]')&&!recognition)store.refresh().then(resumeImportCards);});document.addEventListener('visibilitychange',()=>{if(document.hidden){stopSpeech();store.flush();}else if(!recognition){resumeImportCards();}});
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
