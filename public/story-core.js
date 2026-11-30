export const JOURNEY_ROUTES={
 en:{title:'British Adventure',stops:['London · Big Ben','Bath · Römische Bäder','Stonehenge','Liverpool · Royal Albert Dock','Edinburgh Castle']},
 fr:{title:'Bonjour, aventure!',stops:['Paris · Eiffelturm','Mont-Saint-Michel','Bordeaux · Place de la Bourse','Lyon · Fourvière','Nice · Promenade']}
};
const storyCast={capybara:'Lumi',owl:'Echo',fox:'Flux',bot:'Byte'};
const storyThemes={
 Schule:{match:/schule|school|unterricht|class|pencil|teacher|école|crayon|heft|september/i,
  problem:'Die Durchsage hat aus „Pause“ versehentlich „Pinguin“ gemacht. Jetzt wartet die ganze Klasse auf einen Pinguin.',
  clue:'Die Schulsprecherin hat den richtigen Begriff auf die Rückseite eines Stundenplans gekritzelt.',
  gag:'Der Pinguin war längst da. Er hatte nur eine Vertretungsstunde.'},
 Küche:{match:/küche|kitchen|essen|frühstück|food|cuisine|apple|cheese|bread|pomme|croissant|restaurant|obst/i,
  problem:'Der Kochautomat nimmt jede Bestellung wörtlich. Gerade hat er versucht, einen Teller Sonne zu servieren.',
  clue:'Der gesuchte Hinweis steht auf der Rückseite einer Speisekarte mit einem verdächtig großen Fettfleck.',
  gag:'Der Kochautomat druckt eine Quittung für „eine Portion Überraschung“. Trinkgeld nimmt er in Rosinen.'},
 Tiere:{match:/tier|animal|zoo|hund|cat|dog|chat|chien|fuchs|bird|oiseau|horse/i,
  problem:'Eine Ente trägt eine Warnweste und behauptet steif und fest, sie sei hier für die Verkehrswacht zuständig.',
  clue:'An der Warnweste hängt ein laminiertes Schild. Die Ente tippt mit dem Schnabel darauf.',
  gag:'Die Ente quittiert die Lösung mit einem einzigen Quak. Für Applaus fehlt ihr die Zweithand.'},
 Unterwegs:{match:/reise|travel|unterwegs|journey|transport|bahnhof|city|stadt|bus|train|gare|voyage|verkehr/i,
  problem:'Am Fahrplan blinkt ein siebtes Gleis. Das Problem ist nur: Der Bahnhof hat exakt zwei.',
  clue:'Auf einem alten Ticket steht die Vokabel, die auch auf der Anzeige zu sehen ist.',
  gag:'Der verspätete Zug kommt schließlich pünktlich. Er hatte nur den falschen Wochentag.'},
 Sport:{match:/sport|game|fußball|football|tennis|match|ball|basket/i,
  problem:'Die Anzeigetafel vergibt Punkte für gute Ausreden. Der Schiedsrichter führt 7:0.',
  clue:'In der Sporttasche liegt ein Kärtchen mit dem Stichwort für den echten Spielstand.',
  gag:'Das Publikum fordert eine Wiederholung. Gemeint ist die Pause.'},
 Technik:{match:/technik|tech|arbeit|work|computer|robot|digital|code|ordinateur|email/i,
  problem:'Ein Lieferroboter hat sich selbst ein Paket geschickt und weigert sich, für sich zu unterschreiben.',
  clue:'Der Lieferschein enthält einen Hinweis in der Lernsprache. Die deutsche Bedeutung steht auf einem zweiten Zettel.',
  gag:'Auf dem Rücksendeetikett steht „Empfänger verschwunden“. Der Roboter guckt demonstrativ zur Seite.'},
 Entdecken:{match:/$^/,
  problem:'Ein Automat spuckt statt einer Karte drei Wetterberichte und ein verblüffend trockenes Paar Socken aus.',
  clue:'Eine der Socken steckt in einer durchsichtigen Tüte. Auf dem Klebestreifen steht der gesuchte Begriff.',
  gag:'Das Fundbüro ist erleichtert. Es sucht seit Wochen nach exakt einer dieser Socken.'}
};
const storyHooks=[
 'Kaum schnappt der Reisepass zu, rutscht eine Skizze mit einem schiefen Stern heraus. Jemand hat „Öffnen, wenn du den zweiten Stempel hast“ darauf gekritzelt.',
 'Im Umschlag steckt ein Ticket, das nur rückwärts bedruckt ist. Auf der Rückseite glimmt eine neue Adresse.',
 'Die letzte Zeile der Karte hat sich bewegt. Jetzt zeigt sie auf etwas, das noch gar keinen Namen hat.',
 'Unter dem Stempel taucht eine winzige Zeichnung auf. Das sieht verdächtig nach einem Schlüssel mit Schuhen aus.',
 'Der letzte Stempel sitzt. Beim Zuklappen purzelt ein nagelneuer Reisepass aus dem alten. Auf Seite eins klebt ein gelbes Post-it.'
];

const storyLine=(value,max)=>typeof value==='string'?
 value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,max):'';
const storyTerm=value=>storyLine(value,90).split(/\s+[–—]\s+|[;|/]/)[0].trim();
const storyToken=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value)?value:'';
export const storyHero=avatar=>storyCast[avatar]||'Lumi';
export const storyStation=(language,step)=>JOURNEY_ROUTES[language].stops[(step-1)%5];

export function cleanChapter(value){
 const title=storyLine(value?.title,90),ending=storyLine(value?.ending,280),recap=storyLine(value?.recap,180);
 const paragraphs=Array.isArray(value?.paragraphs)?value.paragraphs.slice(0,4).map(row=>storyLine(row,430)).filter(Boolean):[];
 if(!title||!ending||!recap||paragraphs.length<2)return null;
 if(/https?:\/\/|www\.|<\/?\w/i.test([title,ending,recap,...paragraphs].join(' ')))return null;
 return {title,paragraphs,ending,recap};
}
export function storyKey(language,testId,step){
 return language+':'+(testId?'test:'+testId:'reise')+':'+step;
}
export function cleanStoryEntry(value){
 if(!['en','fr'].includes(value?.language)||!Number.isSafeInteger(value.step)||value.step<1||value.step>50000000)return null;
 const testId=storyToken(value.testId);
 if(value.testId&&!testId||testId&&value.step>5)return null;
 const words=[],seen=new Set();
 for(const row of (Array.isArray(value.words)?value.words:[]).slice(0,5)){
  const term=storyTerm(row?.term),meaning=storyTerm(row?.meaning),key=term.toLocaleLowerCase(value.language);
  if(!term||!meaning||seen.has(key))continue;
  seen.add(key);
  words.push({term,meaning});
 }
 if(!words.length)return null;
 const chapter=cleanChapter(value.chapter);
 return {
  id:storyKey(value.language,testId,value.step),language:value.language,testId,step:value.step,
  avatar:Object.hasOwn(storyCast,value.avatar)?value.avatar:'capybara',
  theme:Object.hasOwn(storyThemes,value.theme)?value.theme:'Entdecken',
  words,createdAt:Number.isSafeInteger(value.createdAt)&&value.createdAt>0?value.createdAt:0,
  ...(chapter?{chapter}:{})
 };
}
export function mergeStoryBook(...books){
 const entries=new Map();
 for(const book of books){
  for(const value of Array.isArray(book)?book.slice(-180):[]){
   const entry=cleanStoryEntry(value);if(!entry)continue;
   const old=entries.get(entry.id);
   if(!old||entry.chapter&&!old.chapter)entries.set(entry.id,entry);
  }
 }
 return [...entries.values()].sort((a,b)=>a.createdAt-b.createdAt).slice(-180);
}
export function chaptersFor(book,language,testId=''){
 return (book||[]).filter(entry=>entry.language===language&&entry.testId===testId).sort((a,b)=>a.step-b.step);
}
export function storyMilestones(previous,current){
 if(current.distance<=previous.distance)return [];
 if(!current.testId){
  const first=Math.floor(previous.distance/20)+1,last=Math.floor(current.distance/20);
  return Array.from({length:last-first+1},(_,index)=>first+index);
 }
 const unlocked=new Map();
 current.stops.forEach((threshold,index)=>{
  if(threshold>previous.distance&&threshold<=current.distance)unlocked.set(threshold,index+1);
 });
 return [...unlocked.values()];
}
export function storyForUnlock(db,language,milestone,focusId,now=Date.now()){
 const {testId='',step}=milestone;
 const test=testId?db.tests.find(row=>row.id===testId):null;
 const visited=test?new Set(test.profile?Object.entries(test.proof||{})
  .filter(([,proof])=>proof.stage>0).map(([id])=>id):test.recalledWordIds||[]):null;
 const latest=db.words.filter(word=>word.language===language&&(testId?visited?.has(word.id):word.recalled))
  .sort((a,b)=>Number(b.id===focusId)-Number(a.id===focusId)
   ||(test?.proof?.[b.id]?.at||b.practice?.at||0)-(test?.proof?.[a.id]?.at||a.practice?.at||0));
 const candidates=latest.slice(0,20);
 const used=new Set(),words=[];
 const points=new Map();
 if(test)for(const [name,theme] of Object.entries(storyThemes)){
  if(theme.match.test(test.name))points.set(name,3);
 }
 for(const word of candidates){
  const term=storyTerm(word.en),meaning=storyTerm(word.de),key=term.toLocaleLowerCase(language);
  if(!term||!meaning||used.has(key))continue;
  used.add(key);words.push({term,meaning});
  const text=[word.topic,word.lesson,term,meaning].filter(Boolean).join(' ');
  for(const [name,theme] of Object.entries(storyThemes)){
   if(theme.match.test(text))points.set(name,(points.get(name)||0)+(word.id===focusId?3:1));
  }
  if(words.length===5)break;
 }
 const theme=[...points].sort((a,b)=>b[1]-a[1])[0]?.[0]||'Entdecken';
 return cleanStoryEntry({language,testId,step,words,theme,avatar:db.journey.avatar,createdAt:now});
}

export function captureJourneyChapters(db,language,previous,current,focusId){
 const existing=new Set(db.storyBook.map(entry=>entry.id)),entries=[];
 for(const step of storyMilestones(previous,current)){
  if(existing.has(storyKey(language,current.testId,step)))continue;
  const entry=storyForUnlock(db,language,{testId:current.testId,step},focusId);
  if(entry)entries.push(entry);
 }
 if(entries.length)db.storyBook=mergeStoryBook(db.storyBook,entries);
 return entries.map(entry=>entry.id);
}

export function fallbackChapter(entry,previous){
 const place=storyStation(entry.language,entry.step),hero=storyHero(entry.avatar);
 const partner=entry.avatar==='capybara'?'das freche Navi Piep':'Lumi';
 const theme=storyThemes[entry.theme],act=(entry.step-1)%5;
 const places={
  en:['vor dem Big Ben in London','bei den Römischen Bädern in Bath','in Stonehenge','am Royal Albert Dock in Liverpool','vor Edinburgh Castle'],
  fr:['am Eiffelturm in Paris','am Mont-Saint-Michel','an der Place de la Bourse in Bordeaux','in Fourvière über Lyon','an der Promenade in Nice']
 };
 const scenes=[
  theme.problem,
  'Auf der Spur aus dem letzten Kapitel klebt ein Kaugummi. Dahinter steckt eine Karte, auf der ein ganzer Platz durchsichtig ist.',
  'Ein Souvenir auf dem Markt leuchtet nur dann, wenn jemand das falsche Wort sagt. Es hat inzwischen die Helligkeit eines Kühlschranks bei Nacht.',
  'Ein winziger Lautsprecher ruft die falsche Haltestelle aus. Zwei sehr verwirrte Tauben steigen trotzdem um.',
  'Die Karte zeigt endlich den richtigen Treffpunkt. Dort steht ein Automat, der statt Münzen eine gute Übersetzung verlangt.'
 ];
 const twists=[
  theme.gag,
  'Die Karte war übrigens vor dem Kaugummi schon klebrig. Jemand hatte versucht, eine Marmeladenstulle damit einzuwickeln.',
  'Das leuchtende Souvenir fährt seine Helligkeit runter. Für eine Sekunde sieht es aus, als wäre es beleidigt.',
  'Die Tauben nicken so ernst, als hätten sie eine Beschwerde beim Verkehrsverbund eingereicht.',
  'Der Automat spuckt den letzten Stempel aus. Auf seiner Anzeige steht: „Wechselgeld in Form eines Rätsels.“'
 ];
 const first=entry.words[0];
 const other=entry.words.slice(1,3).map(word=>'„'+word.term+'“ ('+word.meaning+')');
 const themeNames={Schule:'Die vertauschte Durchsage',Küche:'Suppe mit Systemfehler',Tiere:'Entenpolizei',Unterwegs:'Gleis sieben gibt es nicht',Sport:'Ausreden-Meisterschaft',Technik:'Paket an mich selbst',Entdecken:'Das Sockenrätsel'};
 return {
  title:(previous?[
   'Ein neuer Reisepass','Die durchsichtige Karte','Ein Souvenir auf voller Helligkeit','Die Tauben steigen um','Der letzte Stempel'
  ][act]:themeNames[entry.theme])+' · '+place.split(' · ')[0],
  paragraphs:[
   (previous?'Seit „'+previous.title+'“ steckt der letzte Stempel noch im Reisepass. ':'')+
    hero+' und '+partner+' sind '+places[entry.language][act]+'. '+(previous?scenes[act]:theme.problem),
   theme.clue+' „'+first.term+'“, liest '+hero+' vor. „Das heißt '+first.meaning+'.“ '+
    (other.length?'Auf der Karte stehen noch '+other.join(' und ')+'. Das ist genau die Kombination, die sie gesucht haben. ':
      'Mit der Bedeutung lässt sich der Hinweis entschlüsseln. ')+(previous?twists[act]:theme.gag)
  ],
  ending:storyHooks[(entry.step-1)%5],
  recap:hero+' entschlüsselte in '+place+' einen Hinweis mit „'+first.term+'“ und bekam einen neuen Stempel.'
 };
}
