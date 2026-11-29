import {initMenu} from './navigation.js';
import {initTestSharing} from './test-sharing.js';
import {normalize,judgeAnswer,primaryEnglish,learningPool,roundWords,choiceAnswers,localDay,learningStreak,newWord,migrateDatabase,recordAnswer,parsePairs,journeyStatus,usesMastery,masteryPool,newMastery,roundAnswer,masteredCount,advanceMastery} from './learning-core.js';
import {fetchEducation,renderEducation,resetEducation} from './education.js';
import {renderJourney} from './journey.js';
import {rewardMoment,mistakeMoment} from './reward-copy.js';
import {applyEffects,celebrate} from './rewards.js';
import {wisdom} from './wisdom.js';
import {AccountStore} from './account-store.js';
import {initWordCollection} from './word-collection.js';
import {initImport} from './photo-import.js';
import {MAX_IMPORT_PAIRS} from './import-files.js';
import {matchIndex, pairKey, retainWords, retainTest, removeTestWords, saveWordImport} from './word-management.js';
const $=id=>document.getElementById(id),show=(id,visible=true)=>$(id).classList.toggle('hidden',!visible);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const menu=initMenu();
const modes={choice:'Quiz',type:'Tippen',speak:'Sprechen'};
let testSharing=null;
const incomingTestShareId=/^#test=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reopenShare=location.hash==='#share';const incomingChallengeId=/^#challenge=([a-f0-9]{32})$/.exec(location.hash)?.[1];let incomingChallenge=null;
let db,store,page='learn',screen='home',recognition=null,editing=null,undoAction=null,lastRound=null,summaryRound=null,lastLesson='',lastImportTestId='',lastUserId=null,editingTest=null,selectedTestWords=new Set(),syncMessage='Auf diesem Gerät';
const wordCollection = initWordCollection({
 getDB:()=>db, getWords:()=>languageWords(), getTests:()=>languageTests(),
 persist, render, navigate, toast, decision, editWord, openWordInfo
});
const wordImport = initImport({getDB:()=>db, hasSession:()=>!!db?.session});

function toast(text,undo){$('toasttext').textContent=text;undoAction=undo;show('undo',!!undo);show('toast');}
$('closetoast').onclick=()=>show('toast',false);$('undo').onclick=()=>{undoAction?.();show('toast',false);};
function decision(title,text,yes,no){return new Promise(resolve=>{const d=$('decisiondialog');$('decisiontitle').textContent=title;$('decisiontext').textContent=text;$('decisionyes').textContent=yes;$('decisionno').textContent=no;const done=value=>{d.close();resolve(value);};$('decisionyes').onclick=()=>done(true);$('decisionno').onclick=()=>done(false);d.oncancel=e=>{e.preventDefault();done(false);};d.showModal();});}
function stopSpeech(){recognition?.abort();recognition=null;window.speechSynthesis?.cancel();}
function speak(text,lang){if(!window.speechSynthesis){toast('Vorlesen ist in diesem Browser nicht verfügbar.');return;}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=locale(lang);const voices=speechSynthesis.getVoices();u.voice=voices.find(v=>v.lang.toLowerCase()===u.lang.toLowerCase())||null;u.rate=.85;speechSynthesis.speak(u);}
function persist(){store.save(db);}
const languageName=lang=>lang==='fr'?'Französisch':'Englisch';
const locale=lang=>lang==='fr'?'fr-FR':lang==='en'?'en-GB':'de-DE';
const languageWords=()=>db.words.filter(w=>(w.language||'en')===db.settings.language);
const languageTests=()=>db.tests.filter(t=>(t.language||'en')===db.settings.language);
function showJourney(from=null){renderJourney(db,id=>{db.journey.avatar=id;persist();showJourney();},{from});}
function renderLanguage(){const lang=db.settings.language,name=languageName(lang);$('language').value=lang;$('headerlanguage').textContent=lang.toUpperCase();$('headerlanguage').setAttribute('aria-label','Lernsprache: '+name);$('menulanguagehint').textContent=db.session?'Beende die offene Runde, um die Sprache zu wechseln.':wordImport?.isBusy?.()?'Bitte warte, bis die Analyse abgeschlossen ist.':'Deine Wörter bleiben nach Sprache getrennt.';$('language').disabled=!!db.session||!!wordImport?.isBusy?.();$('editforeignlabel').textContent=name;$('aliasforeignlabel').textContent=name+' – weitere richtige Antworten';$('pairlabel').textContent=name+' und Deutsch – ein Wortpaar pro Zeile';$('pairs').placeholder=lang==='fr'?'Französisches Wort ; deutsche Übersetzung':'Englisches Wort ; deutsche Übersetzung';$('direction').options[1].textContent=name+' → Deutsch';$('direction').options[2].textContent='Deutsch → '+name;}
$('language').onchange=()=>{if(db.session){$('language').value=db.settings.language;return;}if(wordImport.hasDraft()){$('language').value=db.settings.language;menu.close();toast('Bitte zuerst deine noch nicht gespeicherten Wörter übernehmen.');return;}db.settings.language=$('language').value;setScreen('home');db.settings.target='everyday';db.settings.focus='due';db.settings.lesson='';db.settings.topic='';db.settings.testId=languageTests()[0]?.id||'';$('wordsearch').value='';wordCollection.reset();wordImport.reset();lastLesson='';lastImportTestId='';show('learnimported',false);$('saved').textContent='';persist();render();if(page==='journey')showJourney();};
$('openjourney').onclick=()=>navigate('journey');$('journeylearn').onclick=()=>{setScreen('home');navigate('learn');};$('summaryjourney').onclick=()=>{if(summaryRound?.language){db.settings.language=summaryRound.language;renderLanguage();}navigate('journey');showJourney(summaryRound?.journeyStart??null);};
function lessons(){return [...new Set(languageWords().map(w=>w.lesson))].sort((a,b)=>a.localeCompare(b,'de'));}
function topics(){return [...new Set(languageWords().map(w=>w.topic).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));}
function topicOptions(select,value){select.replaceChildren(new Option('Alle Themen',''),...topics().map(t=>new Option(t,t)));select.value=topics().includes(value)?value:'';}
function renderTopics(){topicOptions($('learntopic'),db.settings.topic);topicOptions($('wordtopic'),$('wordtopic').value);$('topiclist').replaceChildren(...[...new Set(['Küche','Schule','Arbeit',...topics()])].map(t=>new Option(t,t)));}
function options(select,value){select.replaceChildren(new Option('Alle Lektionen',''),...lessons().map(l=>new Option(l,l)));select.value=lessons().includes(value)?value:'';}
function render(){if(!db)return;renderLanguage();lastRound=db.recentRound||lastRound;show('sharelast',!!lastRound);applyEffects(db.preferences);renderTopics();const previousImportTest=$('importtest').value;$('importtest').replaceChildren(new Option('Nur in meiner Sammlung speichern',''),new Option('Neuen Test anlegen …','__new__'),...languageTests().map(t=>new Option(t.name,t.id)));$('importtest').value=[...$('importtest').options].some(o=>o.value===previousImportTest)?previousImportTest:'';options($('learnlesson'),db.settings.lesson);options($('filter'),$('filter').value);$('lessonlist').replaceChildren(...lessons().map(l=>new Option(l,l)));renderHome();renderWords();wordImport.refreshMatches();renderAccount();if(screen==='session')renderQuestion();if(page==='journey')showJourney();}
function setScreen(value){screen=value;show('learnhome',value==='home');show('sessionview',value==='session');show('summaryview',value==='summary');}
function navigate(name){menu.close();if(!['learn','words','import','journey'].includes(name))name='learn';stopSpeech();page=name;for(const id of ['learn','words','import','journey'])show(id,id===name);document.querySelectorAll('[data-tab]').forEach(b=>{const active=b.dataset.tab===name;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});history.replaceState(null,'','#'+name);if(name==='journey')showJourney();if(name==='words')renderWords();if(name==='learn'&&screen==='home')renderHome();window.scrollTo({top:0});}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.tab)));$('brandhome').onclick=()=>{setScreen('home');navigate('learn');};window.addEventListener('hashchange',()=>{const id=/^#test=([a-f0-9]{32})$/.exec(location.hash)?.[1];if(id)testSharing?.openShared(id);else navigate(location.hash.slice(1));});
function renderHome(){renderLanguage();const s=db.settings,active=db.session,mastery=active?!!active.mastery:usesMastery(s);renderTestLibrary();$('learnlesson').value=s.lesson;document.querySelectorAll('[data-learn-target]').forEach(b=>{b.classList.toggle('active',b.dataset.learnTarget===s.target);b.setAttribute('aria-pressed',b.dataset.learnTarget===s.target);b.disabled=!!active;});show('lessonsetup',s.target!=='test');show('testsetup',s.target==='test');$('testselection').replaceChildren(...(languageTests().length?languageTests().map(t=>new Option(t.name,t.id)):[new Option('Noch kein Test angelegt','')]));$('testselection').value=s.testId;$('testselection').disabled=!!active||!languageTests().length;$('newtest').disabled=!!active;$('edittest').disabled=!!active;$('testpractice').value=s.testPractice;$('testpractice').disabled=!!active;for(const id of ['roundsize','focus','learntopic'])$(id).closest('label').classList.toggle('hidden',mastery);show('masteryhint',mastery);const test=db.tests.find(t=>t.id===s.testId);show('edittest',!!test);$('testmeta').textContent=test?test.wordIds.filter(id=>db.words.some(w=>w.id===id)).length+' Wörter'+(test.date?' · Test am '+new Date(test.date+'T12:00:00').toLocaleDateString('de'):'')+' · Nur diese Wörter werden geübt.':'Speichere einen Test mit genau den Wörtern, die drankommen.';document.querySelectorAll('[name=mode]').forEach(r=>{r.checked=r.value===s.mode;r.disabled=!!active;});for(const [id,key] of [['roundsize','size'],['direction','direction'],['focus','focus'],['learntopic','topic']]){$(id).value=s[key];$(id).disabled=!!active;}$('learnlesson').disabled=!!active;
 const pool=mastery?masteryPool(db,s):learningPool(db,s);
 const directions={random:'Gemischt',en:s.language.toUpperCase()+' → DE',de:'DE → '+s.language.toUpperCase()};
 const wordCount=active?.items.length??(mastery?pool.length:s.size);
 $('optionssummary').textContent=(mastery?'Ganzer Test':s.size+' Wörter')+' · '+directions[s.direction];
 $('roundsummary').textContent=modes[active?.mode||s.mode]+' · '+languageName(active?.language||s.language);
 $('rounddetails').textContent=(active?.testName||(s.target==='test'&&test?.name)||s.lesson||'Alle meine Wörter')+' · '+wordCount+(wordCount===1?' Wort':' Wörter');
 $('poolhint').textContent=active
  ?mastery?`${masteredCount(active)} von ${wordCount} geschafft. Dein Stand ist gespeichert.`:`Deine Runde wartet: ${active.results.length} von ${wordCount} beantwortet.`
  :pool.length?mastery?'Übe den ganzen Test, bis jedes Wort einmal richtig war.':`${pool.length} Wörter bereit. Du übst ${Math.min(pool.length,s.size)} davon.`:'Für diese Auswahl sind gerade keine Wörter bereit.';
 $('start').textContent=active?'Weiterspielen':mastery?'Test üben':'LET’S PLAY!';
 $('start').disabled=!active&&!pool.length;show('freshround',!!active);show('practiceall',!active&&!mastery&&!pool.length&&!!learningPool(db,{...s,focus:'all'}).length);
 $('modehint').textContent=active?'Beende zuerst deine offene Runde, um die Einstellungen zu ändern.':s.mode==='speak'?(s.language==='fr'?'Französisch.':'Britisches Englisch.')+' Du prüfst den erkannten Text vor der Antwort.':'Ein Move. Eine ganze Runde. Du entscheidest.';
 $('todaycount').textContent=db.history[localDay()]?.total||0;$('wordcount').textContent=languageWords().length;$('mastered').textContent=languageWords().filter(w=>w.level>=4).length;$('learningdays').textContent=learningStreak(db.history);$('accuracy').textContent=(db.total?Math.round(db.correct/db.total*100):0)+' %';$('total').textContent=db.total;$('stars').textContent=db.stars;$('levelname').textContent='Level '+(Math.floor(db.stars/100)+1);$('levelpoints').textContent=(db.stars%100)+' / 100 XP';$('levelprogress').value=db.stars%100;
 const journey=journeyStatus(db);$('homerank').textContent=journey.rank;$('homejourneyhint').textContent=journey.distance+(journey.distance===1?' Schritt · ':' Schritte · ')+(20-journey.position%20)+' bis zur nächsten Station';$('weekhistory').replaceChildren();for(let i=6;i>=0;i--){const day=new Date();day.setDate(day.getDate()-i);const n=db.history[localDay(day)]?.total||0;const cell=el('div',undefined,'week-day'+(n?' done':''));cell.append(el('span',day.toLocaleDateString('de',{weekday:'short'})),el('strong',n));cell.title=n+' Antworten am '+day.toLocaleDateString('de');$('weekhistory').append(cell);}
}
$('setupform').addEventListener('change',()=>{if(db.session)return;db.settings={...db.settings,topic:$('learntopic').value,testId:$('testselection').value,testPractice:$('testpractice').value,lesson:$('learnlesson').value,mode:document.querySelector('[name=mode]:checked').value,size:Number($('roundsize').value),direction:$('direction').value,focus:$('focus').value};persist();renderHome();});
$('menutestlearn').onclick=()=>{if(db.session){menu.close();toast('Beende zuerst deine offene Runde, um einen Test auszuwählen.');return;}document.querySelector('[data-learn-target="test"]').click();menu.open('round');};
$('crewbutton').onclick=()=>{if(lastRound){$('sharechallenge').click();return;}setScreen('home');navigate('learn');toast('Spiel zuerst eine Runde. Danach kannst du genau diese Runde teilen.');$('start').focus({preventScroll:false});};
$('setupform').onsubmit=e=>{e.preventDefault();if(db.session){setScreen('session');renderQuestion();}else startRound();};
$('freshround').onclick=async()=>{if(await decision('Eine neue Runde?','Deine bisherigen Antworten und Lernpunkte bleiben erhalten. Die offene Runde wird beendet.','Neue Runde vorbereiten','Runde behalten')){db.session=null;persist();renderHome();}};
$('practiceall').onclick=()=>{db.settings.focus='all';persist();renderHome();};
function startRound(ids,mode){
 if(ids?.length){const first=db.words.find(w=>w.id===ids[0]);if(first)db.settings.language=first.language||'en';}
 const settings=db.settings,mastery=!ids&&usesMastery(settings),pool=mastery?masteryPool(db):learningPool(db);
 const selected=ids?ids.map(id=>db.words.find(w=>w.id===id)).filter(Boolean):roundWords(pool,{...settings,size:mastery?pool.length:settings.size,lesson:'',topic:mastery?'':settings.topic,focus:'all'});
 if(!selected.length){toast('Für diese Runde sind keine Wörter vorhanden.');return;}
 const test=settings.target==='test'?db.tests.find(t=>t.id===settings.testId):null;
 const items=selected.map(w=>({id:w.id,from:settings.direction==='random'?(Math.random()<.5?'en':'de'):settings.direction}));
 db.session={language:settings.language,journeyStart:journeyStatus(db).distance,testId:test?.id||'',testName:test?.name||'',items,results:[],index:0,lesson:settings.lesson,mode:mode||settings.mode,stars:0,...(mastery?{mastery:newMastery(items)}:{})};
 persist();setScreen('session');navigate('learn');renderQuestion();
}
function current(){const s=db.session;if(!s)return null;const item=s.items[s.index];const savedWord=db.words.find(w=>w.id===item?.id);const w=savedWord&&item.challengeWord?{...savedWord,...item.challengeWord}:savedWord;if(!w)return null;const to=item.from==='en'?'de':'en';return {s,w,item,to,answerLang:to==='en'?(w.language||'en'):'de',expected:to==='en'?primaryEnglish(w.en):w.de,aliases:[...(w.aliases?.[to]||[]),...(s.challenge?[]:db.words.filter(other=>other.id!==w.id&&(other.language||'en')===(w.language||'en')&&normalize(other[item.from])===normalize(w[item.from])).map(other=>to==='en'?primaryEnglish(other.en):other.de)),...(to==='en'?[w.en]:[])]};}
function renderQuestion(){renderLanguage();stopSpeech();const c=current();if(!c){db.session=null;setScreen('home');renderHome();return;}const {s,w,item,to,answerLang,expected,aliases}=c;const result=roundAnswer(s);$('sessionmode').textContent=modes[s.mode];$('sessiontest').textContent=s.testName?'Test: '+s.testName:'';show('sessiontest',!!s.testName);const progress=$('roundprogress');
 const answered=s.mastery?masteredCount(s):s.results.length;
 $('round').textContent=(s.mastery?answered:s.index+1)+' / '+s.items.length+(s.mastery?' richtig':'');
 progress.max=s.items.length;progress.value=answered;progress.setAttribute('aria-label',s.mastery?'Richtig beantwortete Testwörter':'Fortschritt dieser Runde');$('ask').textContent=to==='en'?'WAS HEISST DAS AUF '+languageName(w.language).toUpperCase()+'?':'WAS HEISST DAS AUF DEUTSCH?';$('question').textContent=w[item.from];$('listen').onclick=()=>speak(w[item.from],item.from==='en'?(w.language||'en'):'de');$('answers').replaceChildren();show('feedback',false);show('next',false);show('wisdom',false);$('wisdom').open=false;
 if(s.mode==='choice'){if(!item.choices){
  let candidates=db.words;
  if(s.testId||s.challenge){
   const wordsById=new Map(db.words.map(word=>[word.id,word]));
   candidates=s.items.map(i=>i.challengeWord?{...wordsById.get(i.id),...i.challengeWord}:wordsById.get(i.id)).filter(Boolean);
  }
  item.choices=choiceAnswers(w,candidates,to,aliases);
  if(s.mastery&&item.choices.length<4)item.choices=choiceAnswers(w,db.words,to,aliases);
  persist();
 }
 const choices=item.choices;const grid=el('div',undefined,'choice-grid');choices.forEach(value=>{const b=el('button',value,'choice');b.type='button';b.disabled=!!result;b.onclick=()=>check(value);if(result&&judgeAnswer(value,expected,answerLang,aliases).correct)b.classList.add('correct');if(result&&!result.correct&&value===result.answer)b.classList.add('wrong');grid.append(b);});$('answers').append(grid);
 }else{const form=el('form',undefined,'answer-form'),label=el('label',s.mode==='speak'?'Erkannter Text – bei Bedarf korrigieren':'Deine Antwort');label.htmlFor='answerinput';const input=el('input');input.id='answerinput';input.autocomplete='off';input.spellcheck=false;input.autocapitalize='off';input.lang=locale(answerLang);input.value=result?.answer||'';input.disabled=!!result;
 if(s.mode==='speak'){const tools=el('div',undefined,'speech-tools'),mic=el('button','Antwort sprechen','secondary'),hint=el('p','Danach den Text prüfen und bestätigen.');mic.type='button';mic.disabled=!!result;const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Recognition){mic.disabled=true;hint.textContent='Dieser Browser unterstützt kein Diktieren. Du kannst die Antwort hier eingeben oder das Tastaturmikrofon nutzen.';}mic.onclick=()=>{stopSpeech();const rec=new Recognition();recognition=rec;rec.lang=locale(answerLang);rec.maxAlternatives=3;rec.interimResults=false;mic.disabled=true;hint.textContent='Ich höre zu …';rec.onresult=e=>{input.value=e.results[0][0].transcript;hint.textContent='Bitte prüfen. Erst „Antwort prüfen“ wertet deine Antwort.';input.focus();};rec.onerror=e=>{hint.textContent=e.error==='not-allowed'?'Mikrofon ist gesperrt. Bitte im Browser erlauben oder die Antwort eingeben.':'Nicht verstanden. Versuche es noch einmal oder korrigiere den Text.';};rec.onend=()=>{mic.disabled=false;recognition=null;};try{rec.start();}catch{mic.disabled=false;hint.textContent='Das Mikrofon konnte nicht gestartet werden. Bitte erneut versuchen.';}};tools.append(mic,hint);form.append(tools);}
 const submit=el('button','Antwort prüfen','primary large');submit.type='submit';submit.disabled=!!result;form.append(label,input,submit);form.onsubmit=e=>{e.preventDefault();if(input.value.trim())check(input.value);else input.focus();};$('answers').append(form);if(!result&&s.mode==='type')setTimeout(()=>input.focus({preventScroll:true}),50);
 }if(result)renderFeedback(result,c);
}
function check(answer){const c=current();if(!c||roundAnswer(c.s))return;stopSpeech();const verdict=judgeAnswer(answer,c.expected,c.answerLang,c.aliases);const previousLevel=Math.floor(db.stars/100),previousRank=journeyStatus(db).rank;const earned=recordAnswer(db,db.words.find(w=>w.id===c.w.id)||c.w,verdict.correct);c.s.stars+=earned;const rewardOptions={streak:db.streak,comeback:c.s.results.at(-1)?.correct===false,rankUp:journeyStatus(db).rank!==previousRank?journeyStatus(db).rank:'',levelUp:Math.floor(db.stars/100)>previousLevel};const moment=verdict.correct?rewardMoment(rewardOptions):null;c.s.results.push({cheer:moment?.headline||mistakeMoment(),id:c.w.id,from:c.item.from,answer,expected:c.expected,...verdict});if(c.s.mastery)c.s.mastery.attempts++;persist();renderQuestion();$('next').focus({preventScroll:true});if(moment)celebrate(earned,db.preferences,{...rewardOptions,moment});}
function wordLinks(container,word,language=db.settings.language){container.replaceChildren();const term=primaryEnglish(word).replace(/^to\s+/i,'').split(/\s*[;|]\s*/)[0].trim();if(!term){container.append(el('p','Gib zuerst ein Wort ein.','hint'));return;}for(const [label,base] of [['Wörterbuch (Wiktionary)','https://en.wiktionary.org/wiki/Special:Search?search='],[(language==='fr'?'Französische':'Englische')+' Wikipedia','https://'+language+'.wikipedia.org/wiki/Special:Search?search=']]){const a=el('a',label);a.href=base+encodeURIComponent(term);a.target='_blank';a.rel='noopener noreferrer';container.append(a);}}
function renderFeedback(result,c){$('wisdom').querySelector('h2').textContent=c.w.language==='fr'?'Plus qu’un mot.':'More than a word.';const box=$('feedback');box.replaceChildren(el('strong',result.correct?(result.cheer||'Sitzt!'):(result.cheer||'Noch nicht ganz.')));box.classList.toggle('wrong',!result.correct);box.append(el('p',result.correct?(result.variant?'Andere Schreibweise erkannt. Deine britische Zielform: '+c.expected:'Gut gemerkt.'): 'Die Antwort lautet: '+c.expected));if(c.s.mastery&&!result.correct)box.append(el('p','Dieses Wort kommt noch einmal dran.'));
 show('feedback');show('next');const finished=c.s.mastery?masteredCount(c.s)===c.s.items.length:c.s.index===c.s.items.length-1;
 $('next').textContent=finished?(c.s.mastery?'Test abschließen':'Runde abschließen'):c.s.mastery&&c.s.mastery.pending.length===1?'Noch einmal versuchen':'Nächstes Wort';const info=c.w.language==='fr'?null:wisdom[normalize(primaryEnglish(c.w.en)).replace(/^to /,'')];wordLinks($('learnlinks'),c.w.en,c.w.language||'en');show('wisdom');show('wisdomtip',!!info);show('wisdomexample',!!info);$('wisdomcontext').textContent=c.w.context||'';show('wisdomcontext',!!c.w.context);show('wisdomlisten',!!info);if(info){$('wisdomtip').textContent=info[1];$('wisdomexample').textContent=info[2];$('wisdomlisten').onclick=()=>speak(info[2],'en');show('wisdom');}showWordEducation(c);}
$('next').onclick=()=>{
 const s=db.session;
 if(!s||!roundAnswer(s))return;
 const ongoing=s.mastery?advanceMastery(s):s.index+1<s.items.length;
 if(ongoing){
  if(!s.mastery)s.index++;
  persist();renderQuestion();$('question').closest('.exercise').scrollIntoView({block:'start',behavior:'instant'});return;
 }
 summaryRound=s;
 if(!s.mastery){lastRound=structuredClone(s);db.recentRound=lastRound;show('sharelast');}
 db.session=null;persist();setScreen('summary');renderLanguage();
 const gained=journeyStatus(db,s.language||'en').distance-(s.journeyStart||0);
 $('summaryjourney').textContent=gained>0?'+'+gained+(gained===1?' Lernschritt · Reise ansehen':' Lernschritte · Reise ansehen'):'Meine Reise ansehen';
 const correct=s.mastery?s.items.length:s.results.filter(r=>r.correct).length;
 const perfect=s.mastery?s.mastery.attempts===s.items.length:correct===s.items.length;
 $('summarytitle').textContent=s.mastery?'ALLE WÖRTER GESCHAFFT!':perfect?'PERFECT RUN!':correct>=s.items.length/2?'STARK GESPIELT!':'RUNDE GESCHAFFT!';
 $('summarytext').textContent=s.mastery
  ?`${correct} von ${s.items.length} Testwörtern richtig · ${s.mastery.attempts} Antworten · ${s.stars} Lernpunkte.`
  :`${correct} von ${s.items.length} richtig · ${s.stars} Lernpunkte. ${perfect?'Zeit für eine Pause oder die nächste Runde.':'Schwierige Wörter kommen früher wieder.'}`;
 $('summarymistakes').replaceChildren(...s.results.filter(r=>!r.correct).map(r=>el('p',(db.words.find(w=>w.id===r.id)?.[r.from]||'')+' → '+r.expected)));
 show('retrymistakes',correct<s.items.length);show('sharechallenge',!s.mastery);show('challengecomparison',!!s.challenge);
 if(s.challenge){const theirs=s.challenge.correct;$('challengecomparison').replaceChildren(el('strong',correct>theirs?'Du hast den geteilten Lernstand übertroffen.':correct===theirs?'Gleichstand. Gemeinsam gut gelernt.':'Eine neue Bestmarke wartet.'),el('p',`Du: ${correct} / ${s.items.length} · ${s.challenge.nickname}: ${theirs} / ${s.items.length}`));}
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

async function openWordInfo(id){
 const word=db.words.find(w=>w.id===id);if(!word)return;const owner=lastUserId,dialog=el('dialog',undefined,'word-info-dialog'),heading=el('div',undefined,'dialog-heading'),title=el('h2',word.en+' · '+word.de),close=el('button','Schließen','text-button'),content=el('div'),status=el('p','','hint');title.id='wordinfotitle';dialog.setAttribute('aria-labelledby',title.id);status.setAttribute('role','status');heading.append(title,close);dialog.append(heading);if(word.context)dialog.append(el('blockquote',word.context,'book-example'));dialog.append(content,status);document.body.append(dialog);close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.showModal();
 if(word.education){renderEducation(content,word.education,word.language||'en',speak);if(word.education.version===3&&word.education.explanationLanguage===(word.language||'en'))return;}
 const info=word.language==='fr'?null:wisdom[normalize(primaryEnglish(word.en)).replace(/^to /,'')];if(info&&!word.education){content.append(el('p',info[1]),el('blockquote',info[2]));const listen=el('button','Beispiel anhören','text-button');listen.onclick=()=>speak(info[2],'en');content.append(listen);}
 if(!store.user){status.textContent='Für zusätzliche KI-Erklärungen und Verbformen bitte anmelden.';const login=el('button','Konto öffnen','secondary');login.onclick=()=>{dialog.close();$('accountbutton').click();};dialog.append(login);return;}
 status.textContent='Erklärung, Beispielsatz und gegebenenfalls Verbformen werden geladen …';try{const education=await enrichSavedWord(word);if(!dialog.open||owner!==lastUserId)return;if(education){renderEducation(content,education,word.language||'en',speak);status.textContent='';}else status.textContent='Das Wort wurde inzwischen geändert. Bitte erneut öffnen.';}catch(error){if(dialog.open&&owner===lastUserId)status.textContent=error.message;}
}

function editWord(id=null){editorGeneration++;editorEducation=null;editing=id;const w=db.words.find(w=>w.id===id);editorEducation=w?.education||null;$('worddetails').open=!!w;$('editeducation').replaceChildren();if(editorEducation)renderEducation($('editeducation'),editorEducation,w.language||'en',speak);$('saveword').textContent=w?'Änderungen speichern':'Wort aufnehmen';$('quickwordhint').textContent=store.user?'Ein Wort genügt. Übersetzung, Thema und Lernkarte werden mit KI ergänzt.':'Mit Anmeldung ergänzt die KI dein Wort. Ohne Anmeldung kannst du die Übersetzung unter Details eintragen.';$('worddialogtitle').textContent=w?'Wort bearbeiten':'Wort hinzufügen';$('editen').value=w?.en||'';$('edittopic').value=w?.topic||'';$('editde').value=w?.de||'';$('editlesson').value=w?.lesson||$('filter').value||'Meine Vokabeln';$('aliasen').value=w?.aliases?.en?.join('; ')||'';$('aliasde').value=w?.aliases?.de?.join('; ')||'';$('worderror').textContent='';wordLinks($('editlinks'),w?.en||'');$('worddialog').showModal();}
$('editen').addEventListener('input',()=>{editorEducation=null;$('editeducation').replaceChildren();wordLinks($('editlinks'),$('editen').value);});$('editde').addEventListener('input',()=>{editorEducation=null;$('editeducation').replaceChildren();});$('addword').onclick=()=>editWord();document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
async function completeEditor(){
 const generation=editorGeneration,word=$('editen').value.trim(),meaning=$('editde').value.trim(),language=db.settings.language,owner=lastUserId;if(!word)throw Error('Gib zuerst ein Wort ein.');
 $('worderror').textContent='Übersetzung und Lernkarte werden ergänzt …';
 const info=await fetchEducation(word,language,meaning);
 if(generation!==editorGeneration||owner!==lastUserId||!$('worddialog').open||$('editen').value.trim()!==word||$('editde').value.trim()!==meaning)throw Error('Die Eingabe hat sich geändert. Bitte erneut speichern.');
 if(!meaning)$('editde').value=info.translation;if(!$('edittopic').value.trim())$('edittopic').value=info.topic;editorEducation=info;
 renderEducation($('editeducation'),info,language,speak);$('worderror').textContent='';return info;
}
$('enrichword').onclick=async()=>{if(wordBusy)return;wordBusy=true;$('enrichword').disabled=true;$('saveword').disabled=true;try{await completeEditor();$('worddetails').open=true;}catch(error){$('worderror').textContent=error.message;$('worddetails').open=true;}finally{wordBusy=false;$('enrichword').disabled=false;$('saveword').disabled=false;}};
$('wordform').onsubmit=async e=>{e.preventDefault();if(wordBusy)return;let en=$('editen').value.trim(),de=$('editde').value.trim();const lesson=$('editlesson').value.trim()||'Meine Vokabeln';if(!en)return;
 const generation=editorGeneration,owner=lastUserId;if(!de){wordBusy=true;$('saveword').disabled=true;try{await completeEditor();de=$('editde').value.trim();}catch(error){$('worderror').textContent=error.message;$('worddetails').open=true;$('editde').focus();return;}finally{wordBusy=false;$('saveword').disabled=false;}}if(generation!==editorGeneration||owner!==lastUserId)return;
 if(db.words.some(w=>w.id!==editing&&(w.language||'en')===db.settings.language&&pairKey(w.en,w.de)===pairKey(en,de))){$('worderror').textContent='Dieses Wortpaar steht bereits in deiner Sammlung. Du findest es über die Wortsuche.';return;}
 const w=db.words.find(w=>w.id===editing)||newWord(en,de,lesson,db.settings.language);const original=editing?JSON.stringify(w):'';if(w.en!==en||w.de!==de){w.education=null;delete w.context;}
 Object.assign(w,{en,de,lesson,topic:$('edittopic').value.trim(),aliases:{en:$('aliasen').value.split(';').map(s=>s.trim()).filter(Boolean),de:$('aliasde').value.split(';').map(s=>s.trim()).filter(Boolean)}});
 if(editorEducation)w.education=editorEducation;if(!editing)db.words.push(w);else if(JSON.stringify(w)!==original)retainWords(db,[w.id]);persist();$('worddialog').close();render();if(!w.education&&store.user)enrichSavedWord(w).then(()=>{if(page==='words')renderWords();}).catch(()=>{});
};
const educationAttempts=new Map();
async function enrichSavedWord(word){
 if(word.education?.version===3&&word.education.explanationLanguage===(word.language||'en'))return word.education;const owner=lastUserId,wordId=word.id,term=word.en,meaning=word.de,language=word.language||'en';
 const info=await fetchEducation(term,language,meaning);const currentWord=db.words.find(w=>w.id===wordId);
 if(owner!==lastUserId||!currentWord||currentWord.en!==term||currentWord.de!==meaning)return null;
 currentWord.education=info;if(!currentWord.topic)currentWord.topic=info.topic;persist();return info;
}
async function showWordEducation(c){
 const container=$('educationblock'),status=$('educationstatus'),word=db.words.find(w=>w.id===c.w.id);container.replaceChildren();status.textContent='';if(!word)return;
 if(word.education){renderEducation(container,word.education,word.language||'en',speak);show('wisdomtip',false);show('wisdomexample',false);show('wisdomlisten',false);if(word.education.version===3&&word.education.explanationLanguage===(word.language||'en'))return;}
 if(!store.user){if(word.language==='fr'||!wisdom[normalize(primaryEnglish(word.en)).replace(/^to /,'')])status.textContent='Melde dich an, damit die KI Erklärung, Beispielsatz und Verbformen ergänzen kann.';return;}
 const key=[word.id,word.en,word.de].join('|');if(educationAttempts.has(key)){status.textContent=educationAttempts.get(key);return;}educationAttempts.set(key,'Deine Lernkarte wird vorbereitet …');status.textContent='Deine Lernkarte wird vorbereitet …';
 try{const info=await enrichSavedWord(word);educationAttempts.delete(key);if(info&&current()?.w.id===word.id&&screen==='session'){renderEducation(container,info,word.language||'en',speak);status.textContent='';show('wisdomtip',false);show('wisdomexample',false);show('wisdomlisten',false);}}
 catch(error){educationAttempts.set(key,error.message);if(current()?.w.id===word.id&&screen==='session')status.textContent=error.message;}
}
document.querySelectorAll('[data-learn-target]').forEach(b=>b.onclick=()=>{if(db.session)return;db.settings.target=b.dataset.learnTarget;db.settings.topic='';if(db.settings.target==='test'&&!languageTests().some(t=>t.id===db.settings.testId))db.settings.testId=languageTests()[0]?.id||'';if(b.dataset.learnTarget==='everyday')db.settings.lesson='';db.settings.focus=b.dataset.learnTarget==='test'?'all':'due';persist();renderHome();});
function renderTestLibrary(){
 const list=$('testlibrary');
 list.replaceChildren();
 const tests=languageTests();
 if(!tests.length){list.append(el('p','Für '+languageName(db.settings.language)+' hast du noch keine Tests.','hint'));return;}
 for(const test of tests){
  const card=el('div',undefined,'test-library-card');
  const title=el('strong',test.name);
  const detail=el('p',test.wordIds.length+(test.wordIds.length===1?' Wort':' Wörter')+(test.date?' · '+new Date(test.date+'T12:00:00').toLocaleDateString('de'):''));
  const controls=el('div',undefined,'test-library-actions');
  const practise=el('button','Zum Üben','secondary compact');
  practise.type='button';practise.disabled=!!db.session||!test.wordIds.length;
  practise.setAttribute('aria-label',test.name+' zum Üben auswählen');
  practise.onclick=()=>{
   Object.assign(db.settings,{target:'test',testId:test.id,topic:'',lesson:'',focus:'all'});
   persist();setScreen('home');navigate('learn');
  };
  const edit=el('button','Bearbeiten','text-button');
  edit.type='button';edit.setAttribute('aria-label',test.name+' bearbeiten');edit.dataset.menuDismiss='';
  edit.onclick=()=>openTest(test.id);
  controls.append(practise,edit);card.append(title,detail,controls);list.append(card);
 }
}
$('librarynewtest').onclick=()=>openTest();
function openTest(id=null,seed=[]){editingTest=id;const test=db.tests.find(t=>t.id===id);selectedTestWords=new Set(test?.wordIds||seed);$('testdialogtitle').textContent=test?'Vokabeltest bearbeiten':'Vokabeltest anlegen';$('testname').value=test?.name||'';$('testdate').value=test?.date||'';$('testsearch').value='';$('testonlyselected').checked=!!test;show('testmembersfilter',!!test);options($('testlesson'),'');topicOptions($('testtopic'),'');$('testerror').textContent='';show('deletetest',!!test);renderTestWords();$('testdialog').showModal();}
function testVisibleWords(){const q=normalize($('testsearch').value),lesson=$('testlesson').value,topic=$('testtopic').value;return languageWords().filter(w=>(!$('testonlyselected').checked||selectedTestWords.has(w.id))&&(!lesson||w.lesson===lesson)&&(!topic||w.topic===topic)&&(!q||normalize(w.en+' '+w.de).includes(q)));}
function updateTestCount(){$('testselectedcount').textContent=selectedTestWords.size+' Wörter ausgewählt';}
function renderTestWords(){updateTestCount();const list=$('testwordlist');list.replaceChildren();const words=testVisibleWords();if(!words.length)list.append(el('p',db.words.length?'Keine passenden Wörter. Ändere den Filter.':'Füge zunächst unter „Hinzufügen“ deine Vokabeln ein.','empty-state'));for(const w of words){const label=el('label',undefined,'test-word'),check=el('input');check.type='checkbox';check.checked=selectedTestWords.has(w.id);check.onchange=()=>{if(check.checked)selectedTestWords.add(w.id);else selectedTestWords.delete(w.id);updateTestCount();};const terms=el('span'),en=el('strong',w.en),de=el('span',w.de);terms.append(en,de,el('small',w.lesson+(w.topic?' · '+w.topic:'')));label.append(check,terms);list.append(label);}}
$('newtest').onclick=()=>openTest();$('edittest').onclick=()=>openTest(db.settings.testId);$('testsearch').oninput=renderTestWords;$('testonlyselected').onchange=renderTestWords;$('testlesson').onchange=renderTestWords;$('testtopic').onchange=renderTestWords;$('selecttestwords').onclick=()=>{for(const w of testVisibleWords())selectedTestWords.add(w.id);renderTestWords();};$('cleartestwords').onclick=()=>{for(const w of testVisibleWords())selectedTestWords.delete(w.id);renderTestWords();};
$('testfromlesson').onclick=()=>{openTest(null,wordCollection.visibleWords().map(word=>word.id));$('testname').value=$('filter').value||'Mein Vokabeltest';};
$('testform').onsubmit=e=>{e.preventDefault();const name=$('testname').value.trim();if(!name||!selectedTestWords.size){$('testerror').textContent='Gib dem Test einen Namen und wähle mindestens ein Wort aus.';return;}if(!editingTest&&db.tests.length>=100){$('testerror').textContent='Du hast bereits 100 Tests gespeichert. Entferne einen nicht mehr benötigten Test.';return;}const test=db.tests.find(t=>t.id===editingTest)||{id:crypto.randomUUID()};if(editingTest){
 const removed=test.wordIds.filter(id=>!selectedTestWords.has(id));
 if(removed.length)removeTestWords(db,test,removed);
 if(test.name!==name||test.date!==$('testdate').value||test.wordIds.length!==selectedTestWords.size)retainTest(db,test.id);
}
Object.assign(test,{name,language:db.settings.language,date:$('testdate').value,wordIds:[...selectedTestWords]});if(!editingTest)db.tests.push(test);if(!db.session){db.settings.target='test';db.settings.topic='';db.settings.testId=test.id;db.settings.focus='all';}persist();$('testdialog').close();render();setScreen('home');navigate('learn');if(db.session)toast('Test gespeichert. Deine offene Runde bleibt erhalten.');};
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
 const reviewed=wordImport.hasReview();
 const parsed=reviewed?{pairs:wordImport.getPairs(),invalid:[]}:parsePairs($('pairs').value);
 if(parsed.invalid.length){
  const examples=parsed.invalid.slice(0,8).join(', ');
  $('saved').textContent='Bitte prüfe die Zeilen '+examples+(parsed.invalid.length>8?' und weitere':'')+'. Trenne Wortpaare mit Semikolon oder lass den Text von der KI analysieren.';
  return;
 }
 if(!parsed.pairs.length)return;
 if(parsed.pairs.length>MAX_IMPORT_PAIRS){
  $('saved').textContent='Wähle bis zu '+MAX_IMPORT_PAIRS.toLocaleString('de-DE')+' Wortpaare aus.';
  return;
 }
 if(parsed.pairs.some(pair=>pair.slice(0,2).some(term=>term.length>500))){
  $('saved').textContent='Mindestens ein Wortpaar ist zu lang. Kürze die Felder auf höchstens 500 Zeichen.';
  return;
 }
 if(db.imports.length>=500){
  $('saved').textContent='Der Importverlauf enthält 500 Einträge. Mach einen älteren, nicht mehr benötigten Import rückgängig, um Platz zu schaffen.';
  return;
 }
 const matches=matchIndex(db.words,db.settings.language);
 const newKeys=new Set(parsed.pairs.filter(([en,de])=>matches.find(en,de).type!=='exact').map(([en,de])=>pairKey(en,de)));
 if(db.words.length+newKeys.size>MAX_IMPORT_PAIRS){
  $('saved').textContent='Deine Sammlung kann höchstens 10.000 Wörter enthalten. Entferne zuerst Wörter, die du nicht mehr brauchst.';
  return;
 }
 const lesson=$('lesson').value.trim()||'Meine Vokabeln';
 const targetTest=$('importtest').value;
 const newTest=targetTest==='__new__'?{name:$('importtestname').value.trim(),date:$('importtestdate').value}:null;
 if(newTest&&!newTest.name){
  $('saved').textContent='Gib deinem neuen Vokabeltest bitte einen Namen.';
  $('importtestname').focus();
  return;
 }
 if(newTest&&db.tests.length>=100){
  $('saved').textContent='Du hast bereits 100 Tests. Bitte wähle einen vorhandenen Test.';
  return;
 }
 const test=db.tests.find(t=>t.id===targetTest);
 if(targetTest&&!test&&!newTest){
  $('saved').textContent='Dieser Test ist nicht mehr vorhanden. Bitte wähle erneut.';
  return;
 }
 const source=wordImport.source();
 const name=($('importname').value.trim()||source.name||
  (lesson==='Meine Vokabeln'?'Textimport vom '+new Date().toLocaleDateString('de-DE'):lesson)).slice(0,120);
 const result=saveWordImport(db,parsed.pairs,{name,source:source.type,lesson,topic:$('importtopic').value.trim(),test,newTest});
 wordImport.reset();
 persist();
 render();
 if(result.test){
  $('importtest').value=result.test.id;
  show('importnewtest',false);
  $('importtestname').value='';
  $('importtestdate').value='';
 }
 $('saved').textContent=result.added+' neue Wörter gespeichert.'+
  (result.duplicates?' '+result.duplicates+(result.duplicates===1?' Dublette':' Dubletten')+' wiederverwendet.':'')+
  (result.test?' '+result.entry.wordIds.length+' Wörter für „'+result.test.name+'“ verfügbar.':'');
 lastLesson=lesson;
 lastImportTestId=result.test?.id||'';
 $('learnimported').textContent=result.test?'Für diesen Test lernen':'Aus diesem Import lernen';
 $('learnimported').dataset.importId=result.entry.id;
 show('learnimported',true);
 enrichImported(result.entry.createdIds.slice(0,8));
});
let importEnrichment=Promise.resolve();
function enrichImported(ids){
 const owner=lastUserId;if(!store.user)return;const words=ids.map(id=>db.words.find(w=>w.id===id)).filter(w=>w&&!w.education);
 importEnrichment=importEnrichment.then(async()=>{for(const original of words){if(lastUserId!==owner||!store.user)break;const word=db.words.find(w=>w.id===original.id);if(!word||word.education)continue;try{await enrichSavedWord(word);if(page==='words')renderWords();renderTopics();}catch(error){if(page==='import'){$('saved').textContent+=' '+error.message;}break;}}}).catch(()=>{});
}
$('importtest').onchange=()=>show('importnewtest',$('importtest').value==='__new__');
$('learnimported').onclick=()=>{
 if(db.session){setScreen('home');navigate('learn');return;}
 const entry=db.imports.find(row=>row.id===$('learnimported').dataset.importId);
 const test=db.tests.find(row=>row.id===lastImportTestId);
 if(test&&test.language===db.settings.language){
  db.settings.target='test';
  db.settings.testId=test.id;
  db.settings.lesson='';
  db.settings.topic='';
  db.settings.focus='all';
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
function exportData(){const blob=new Blob([JSON.stringify(db,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='nocapvocab-'+localDay()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}$('export').onclick=exportData;
$('restore').onchange=async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;menu.close();try{if(f.size>1250000)throw Error('Bitte eine Sicherung unter 1,25 MB wählen.');const next=migrateDatabase(JSON.parse(await f.text()));if(await decision('Sicherung laden?',`Die Sicherung enthält ${next.words.length} Wörter. Sie ersetzt deinen aktuellen Lernstand${store.user?' auch im Konto':''}. Lade bei Bedarf vorher eine Sicherung herunter.`,'Sicherung übernehmen','Abbrechen')){db=next;persist();setScreen('home');render();toast('Deine Sicherung wurde geladen.');}}catch(err){toast(err.message||'Die Sicherung konnte nicht gelesen werden.');}};
function renderAccount(){if(!store)return;for(const [id,key] of [['prefmotion','motion'],['prefhaptics','haptics'],['prefsound','sound']])$(id).checked=db.preferences[key];const user=store.user;$('accountlabel').textContent=user?(user.name?.split(' ')[0]||'Mein Konto'):'Anmelden';const box=$('accountcontent');box.replaceChildren();if(user){box.append(el('strong',user.name||'Dein ChatGPT-Konto'),el('p',user.email||'Dein persönlicher Wortschatz und Lernfortschritt sind mit diesem Konto verbunden.'));const link=el('a','Abmelden','text-button');link.href='/signout-with-chatgpt?return_to=%2F';link.target='_top';box.append(link);}else{box.append(el('p','Deine Wörter bleiben ohne Anmeldung auf diesem Gerät. Melde dich an, um auf Handy, Tablet und Computer weiterzulernen.'));const link=el('a','Mit ChatGPT anmelden','primary');link.href='/signin-with-chatgpt?return_to=%2F%23learn';link.target='_top';box.append(link);}show('syncnow',!!user||syncMessage.includes('Kontostatus'));$('syncstatus').textContent=syncMessage;}
for(const [id,key] of [['prefmotion','motion'],['prefhaptics','haptics'],['prefsound','sound']])$(id).onchange=()=>{db.preferences[key]=$(id).checked;applyEffects(db.preferences);persist();if(key==='sound'&&db.preferences.sound)celebrate(0,{...db.preferences,haptics:false,motion:false},{preview:true});};
$('previeweffects').onclick=()=>{$('accountdialog').close();celebrate(0,db.preferences,{demo:true});};
$('accountbutton').onclick=()=>{menu.close();renderAccount();$('accountdialog').showModal();};$('syncnow').onclick=async()=>{await store.refresh();await store.flush();};
$('sharelast').onclick=()=>$('sharechallenge').click();
$('sharechallenge').onclick=()=>{if(!lastRound)return;show('sharesignin',!store.user);show('createchallenge',!!store.user);show('sharelinkbox',false);$('sharestatus').textContent='';$('createchallenge').disabled=false;const correct=lastRound.results.filter(r=>r.correct).length;$('sharesummary').textContent=`${correct} von ${lastRound.items.length} richtig · ${modes[lastRound.mode]}. Fordere jemanden mit genau dieser Runde heraus.`;$('sharedialog').showModal();};
$('createchallenge').onclick=async()=>{if(!lastRound)return;const round=structuredClone(lastRound),nickname=$('sharenickname').value.trim()||'Lernbuddy';const items=round.items.map(item=>{const w=db.words.find(w=>w.id===item.id);return w?{language:w.language||'en',en:w.en,de:w.de,aliases:w.aliases,from:item.from,choices:item.choices||[]}:null;});if(items.some(w=>!w)){$('sharestatus').textContent='Ein Wort dieser Runde wurde inzwischen entfernt. Bitte eine neue Runde abschließen.';return;}$('createchallenge').disabled=true;$('sharestatus').textContent='Deine Challenge wird vorbereitet …';try{const response=await fetch('/api/challenges',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:round.testName||round.lesson||'Meine Vokabel-Challenge',nickname,items,mode:round.mode,correct:round.results.filter(r=>r.correct).length}),signal:AbortSignal.timeout(15000)});const data=await response.json();if(!response.ok)throw Error(data.message||'Die Challenge konnte nicht gespeichert werden.');if(!/^[a-f0-9]{32}$/.test(data.id))throw Error('Ungültiger Challenge-Link.');$('shareurl').value=location.origin+'/#challenge='+data.id;show('sharelinkbox');$('sharestatus').textContent='Bereit zum Teilen. Der Link ist 30 Tage gültig.';}catch(error){$('sharestatus').textContent=error.message||'Bitte später erneut versuchen.';$('createchallenge').disabled=false;}};
$('copychallenge').onclick=async()=>{try{await navigator.clipboard.writeText($('shareurl').value);$('sharestatus').textContent='Link kopiert.';}catch{$('shareurl').focus();$('shareurl').select();$('sharestatus').textContent='Bitte den markierten Link kopieren.';}};
$('sendchallenge').onclick=async()=>{if(navigator.share){try{await navigator.share({title:'NoCapVocab Challenge',text:'Schaffst du meine Vokabelrunde?',url:$('shareurl').value});}catch(error){if(error.name!=='AbortError')$('sharestatus').textContent='Bitte den Link über „Link kopieren“ teilen.';}}else $('copychallenge').click();};
async function loadChallenge(id){show('challengebanner');$('challengebannertext').textContent='Challenge wird geladen …';$('openchallenge').disabled=true;try{const response=await fetch('/api/challenges/'+id,{cache:'no-store',signal:AbortSignal.timeout(10000)});const data=await response.json();if(!response.ok)throw Error(data.message||'Challenge nicht verfügbar.');incomingChallenge={id,...data.challenge};$('challengetitle').textContent=incomingChallenge.title;$('challengedescription').textContent=`${incomingChallenge.nickname} hat ${incomingChallenge.correct} von ${incomingChallenge.total} Wörtern geschafft. Deine Lernart: ${modes[incomingChallenge.mode]}.`;$('challengebannertext').textContent='Challenge von '+incomingChallenge.nickname;$('openchallenge').disabled=false;$('challengedialog').showModal();}catch(error){$('challengebannertext').textContent=error.message||'Challenge konnte nicht geladen werden.';}}
$('openchallenge').onclick=()=>{if(incomingChallenge)$('challengedialog').showModal();};
$('startchallenge').onclick=async()=>{if(!incomingChallenge)return;const incoming=incomingChallenge;if(db.session){$('challengeerror').textContent='Du hast eine offene Runde. Beende sie oder wähle dort „Andere Runde vorbereiten“. Die Challenge bleibt hier für dich bereit.';return;}db.settings.language=incoming.language||'en';renderLanguage();const items=incoming.items.map(item=>{let w=db.words.find(w=>(w.language||'en')===(item.language||'en')&&normalize(w.en)===normalize(item.en)&&normalize(w.de)===normalize(item.de));if(!w){w=newWord(item.en,item.de,'Challenge: '+incoming.title,item.language||'en');w.aliases=item.aliases;db.words.push(w);}return {id:w.id,from:item.from,choices:item.choices?.length?item.choices:undefined,challengeWord:{language:item.language||'en',en:item.en,de:item.de,aliases:item.aliases}};});db.settings.mode=incoming.mode;db.settings.target='everyday';db.settings.lesson='';db.settings.direction=incoming.items.every(item=>item.from===incoming.items[0].from)?incoming.items[0].from:'random';db.session={language:db.settings.language,journeyStart:journeyStatus(db).distance,items,results:[],index:0,mode:incoming.mode,lesson:'Challenge: '+incoming.title,testId:'',testName:incoming.title,stars:0,challenge:{id:incoming.id,nickname:incoming.nickname,correct:incoming.correct,title:incoming.title}};persist();$('challengedialog').close();show('challengebanner',false);setScreen('session');navigate('learn');renderQuestion();};
store=new AccountStore({onStatus(kind,message){syncMessage=message;$('syncstatus').textContent=message;$('syncnotice').textContent=['offline','error','conflict'].includes(kind)?message:'';show('syncnotice',['offline','error','conflict'].includes(kind));},onChange(state,user){if(lastUserId!==(user?.id||null)){testSharing?.close();document.querySelector('.word-info-dialog')?.close();editorGeneration++;resetEducation();educationAttempts.clear();stopSpeech();lastRound=null;summaryRound=null;editing=null;lastLesson='';lastImportTestId='';$('importtestname').value='';$('importtestdate').value='';$('importtest').value='';$('importtopic').value='';$('lesson').value='Meine Vokabeln';$('saved').textContent='';show('importnewtest',false);for(const id of ['worddialog','accountdialog','testdialog'])$(id).close();$('pairs').value='';$('wordsearch').value='';show('learnimported',false);wordCollection.reset();wordImport.reset();setScreen('home');}lastUserId=user?.id||null;db=state;lastRound=db.recentRound||null;undoAction=null;show('toast',false);if(screen==='session'&&!db.session)setScreen('home');render();},chooseInitial(guest){return decision('Dein Lernkonto einrichten',`${guest.words.length} Wörter sind auf diesem Gerät vorhanden. Möchtest du diese und deinen Lernfortschritt ins Konto übernehmen?`,'Wörter übernehmen','Mit leerem Konto starten');},chooseConflict(local,remote){return decision('Welchen Lernstand behalten?','Auf einem anderen Gerät wurde auch gelernt. Gerät: '+local.words.length+' Wörter, '+local.total+' Antworten. Konto: '+remote.words.length+' Wörter, '+remote.total+' Antworten. Wähle den Stand, mit dem du weiterlernen möchtest.','Diesen Gerätestand behalten','Stand aus dem Konto laden');}});
testSharing=initTestSharing({getDB:()=>db,getStore:()=>store,persist,render,toast,activate(test){if(db.session){toast('Test gespeichert. Deine offene Runde bleibt erhalten.');return;}db.settings.language=test.language;db.settings.target='test';db.settings.testId=test.id;db.settings.focus='all';db.settings.topic='';persist();setScreen('home');render();navigate('learn');}});
db=store.state;lastUserId=store.user?.id||null;render();navigate(incomingChallengeId?'learn':location.hash.slice(1)||'learn');store.refresh().finally(()=>{if(incomingTestShareId)testSharing.openShared(incomingTestShareId);else if(incomingChallengeId)loadChallenge(incomingChallengeId);else if(reopenShare&&lastRound)$('sharechallenge').click();});
window.addEventListener('online',()=>store.refresh());window.addEventListener('focus',()=>{if(!document.querySelector('dialog[open]')&&!recognition)store.refresh();});document.addEventListener('visibilitychange',()=>{if(document.hidden){stopSpeech();store.flush();}});
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
