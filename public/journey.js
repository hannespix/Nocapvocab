import {journeyStatus,isRecallMode} from './learning-core.js';
const NS='http://www.w3.org/2000/svg';
const routes={en:{title:'British Adventure',stops:['London · Big Ben','Bath · Römische Bäder','Stonehenge','Liverpool · Royal Albert Dock','Edinburgh Castle']},fr:{title:'Bonjour, aventure!',stops:['Paris · Eiffelturm','Mont-Saint-Michel','Bordeaux · Place de la Bourse','Lyon · Fourvière','Nice · Promenade']}};
const characters=[['capybara','Lumi','Capybara'],['owl','Echo','Eule',0],['fox','Flux','Fuchs',1],['bot','Byte','Bot',2]];
let frame;
export function renderJourney(db,onAvatar,{from=null}={}){
 cancelAnimationFrame(frame);const language=db.session?.language||db.settings.language,route=routes[language],state=journeyStatus(db,language),svg=document.getElementById('travelmap'),scene=document.getElementById('journeyscene');
 const test=!!state.testId,complete=test&&state.goal>0&&state.distance===state.goal,empty=test&&!state.goal;
 const activeIndex=complete?4:Math.min(4,test?state.stations:Math.floor(state.position/20));
 const wordsUntilNext=test?state.nextRemaining:20-state.position%20;
 const unit=(count)=>test?(count===1?'Wort':'Wörter'):(count===1?'Lernschritt':'Lernschritte');
 const motion=!db.preferences.quiet&&db.preferences.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 document.getElementById('journeytitle').textContent=route.title;document.getElementById('rankname').textContent=state.rank;
 document.getElementById('journeyscope').textContent=test?'Testreise · '+state.testName:'Allgemeine Sprachreise';
 document.getElementById('journeylearn').textContent=db.session?'Zur Lernrunde':isRecallMode(db.settings.mode)?'Lernrunde vorbereiten':'Jetzt tippen';
 document.getElementById('journeyrankhint').textContent=complete?'Alle Testwörter im gewählten Modus aus dem Kopf abgerufen.':
  empty?'Füge diesem Test Vokabeln hinzu.':state.next?`${state.nextRemaining} ${unit(state.nextRemaining)} bis ${state.next.name}`:'Höchster Rang erreicht. Deine Reise geht weiter.';
 document.getElementById('journeydistance').textContent=test?`${state.distance} von ${state.goal} aus dem Kopf`:`${state.distance} ${unit(state.distance)} · Tour ${state.tour}`;
 const stages=document.getElementById('journeystages');
 if(test){
  const {practiced,spaced,due,legacy}=state.progress;
  stages.textContent=[practiced+' geübt',spaced+' nach Abstand bestätigt',due+' heute wiederholen',
   legacy?legacy+' aus früheren Runden':''].filter(Boolean).join(' · ');
 }else stages.textContent='Deine Sprachreise';
 document.getElementById('journeynext').textContent=complete?'Ziel erreicht!':empty?'Füge diesem Test Vokabeln hinzu.':`Noch ${wordsUntilNext} ${unit(wordsUntilNext)} bis ${route.stops[activeIndex]}.`;
 document.getElementById('journeyprogress').value=state.position;
 document.getElementById('journeygoal').textContent=route.stops[activeIndex];
 document.getElementById('journeygoalsteps').textContent=complete?'Testreise abgeschlossen':empty?'Bereit zum Start':wordsUntilNext+' '+unit(wordsUntilNext)+' bis hierher';
 scene.classList.toggle('scene-still',!motion);scene.style.setProperty('--drift-x','0px');scene.style.setProperty('--drift-y','0px');
 scene.onpointermove=event=>{if(!motion||event.pointerType!=='mouse')return;const rect=scene.getBoundingClientRect();scene.style.setProperty('--drift-x',((event.clientX-rect.left)/rect.width-.5)*12+'px');scene.style.setProperty('--drift-y',((event.clientY-rect.top)/rect.height-.5)*10+'px');};
 scene.onpointerleave=()=>{scene.style.setProperty('--drift-x','0px');scene.style.setProperty('--drift-y','0px');};
 const picker=document.getElementById('avatarpicker');picker.replaceChildren();for(const [id,name,animal]of characters){const b=document.createElement('button');b.type='button';b.className='avatar-choice';b.setAttribute('aria-label',animal+' auswählen');b.setAttribute('aria-pressed',db.journey.avatar===id);const art=document.createElement('span');art.className='avatar-sprite sprite-'+id;art.setAttribute('aria-hidden','true');const text=document.createElement('strong');text.textContent=name;const type=document.createElement('small');type.textContent=animal;b.append(art,text,type);b.onclick=()=>onAvatar(id);picker.append(b);}
 svg.replaceChildren();const node=(tag,attrs={},parent=svg)=>{const n=document.createElementNS(NS,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n;};
 node('title').textContent=test?`${state.testName}. ${state.distance} von ${state.goal} aus dem Kopf.`:`Reisekarte ${route.title}. ${state.distance} ${unit(state.distance)}.`;
 const defs=node('defs'),gradient=node('linearGradient',{id:'trackGradient',x1:'0%',y1:'100%',x2:'100%',y2:'0%'},defs);node('stop',{offset:'0%','stop-color':'#5bf5ff'},gradient);node('stop',{offset:'55%','stop-color':'#a879ff'},gradient);node('stop',{offset:'100%','stop-color':'#ff58c4'},gradient);
 const glow=node('filter',{id:'routeGlow',x:'-100%',y:'-100%',width:'300%',height:'300%'},defs);node('feGaussianBlur',{stdDeviation:6},glow);
 const d='M275 805 C440 780 480 675 355 635 S115 620 185 510 S470 415 355 335 S165 300 215 210 S350 160 402 95';
 node('path',{d,fill:'none',stroke:'#080919','stroke-width':26,'stroke-linecap':'round',opacity:.75});node('path',{d,fill:'none',stroke:'url(#trackGradient)','stroke-width':14,opacity:.32,filter:'url(#routeGlow)'});
 const track=node('path',{d,fill:'none',stroke:'url(#trackGradient)','stroke-width':3,'stroke-linecap':'round',opacity:.75});node('path',{d,fill:'none',stroke:'#eee6ff','stroke-width':2,'stroke-dasharray':'2 20',class:'route-sparks',opacity:.7});
 const length=track.getTotalLength();const visited=node('path',{d,fill:'none',stroke:'#c3ff57','stroke-width':6,'stroke-linecap':'round','stroke-dasharray':length,'stroke-dashoffset':length*(1-state.position/100),class:'travel-progress-path'});
 const list=document.getElementById('stoplist');list.replaceChildren();for(let i=0;i<5;i++){
  const target=test?state.stops[i]:(i+1)*20,done=test?state.distance:state.position;
  const limit=target+' '+unit(target),needed=Math.max(0,target-done);
  const p=track.getPointAtLength(length*(i+1)/5),reached=!empty&&done>=target,next=!complete&&i===activeIndex,color=reached?'#c3ff57':next?'#5bf5ff':'#b39adb';
  const g=node('g',{transform:`translate(${p.x} ${p.y})`,class:'portal-checkpoint'+(next?' checkpoint-next':''),role:'button',tabindex:0,'aria-label':route.stops[i]+', '+(reached?'erreicht':empty?'zum Start':limit)});
  node('ellipse',{cx:0,cy:13,rx:34,ry:17,fill:'#050712',opacity:.8},g);node('ellipse',{cx:0,cy:5,rx:32,ry:19,fill:'#151329',stroke:color,'stroke-width':2},g);node('ellipse',{cx:0,cy:0,rx:32,ry:19,fill:'#242243',stroke:color,'stroke-width':2},g);node('ellipse',{cx:0,cy:0,rx:23,ry:12,fill:color,opacity:reached?.45:.15},g);const number=node('text',{x:0,y:5,'text-anchor':'middle',fill:color,'font-family':'Figtree','font-weight':700,'font-size':15},g);number.textContent=reached?'✓':String(i+1).padStart(2,'0');
  const labelX=p.x>310?-94:94;node('rect',{x:labelX-71,y:22,width:142,height:32,rx:10,fill:'#101026',stroke:color,'stroke-opacity':.5},g);const label=node('text',{x:labelX,y:43,'text-anchor':'middle',fill:'#fff','font-size':16,'font-family':'Figtree','font-weight':600},g);label.textContent=route.stops[i].split(' · ')[0].replace('Edinburgh Castle','Edinburgh');
  const select=()=>{document.getElementById('journeygoal').textContent=route.stops[i];document.getElementById('journeygoalsteps').textContent=reached?'Checkpoint erreicht!':empty?'Bereit zum Start':needed+' '+unit(needed)+' bis hierher';};g.addEventListener('click',select);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}});
  const item=document.createElement('li');item.className=reached?'reached':next?'next-stop':'';const a=document.createElement('strong');a.textContent=route.stops[i];const b=document.createElement('span');b.textContent=reached?'Checkpoint erreicht':empty?'Bereit zum Start':limit;item.append(a,b);list.append(item);
 }
 const marker=node('g',{class:'travel-rider'});node('ellipse',{cx:0,cy:7,rx:42,ry:13,fill:'#5bf5ff',opacity:.45,filter:'url(#routeGlow)'},marker);const floating=node('g',{class:'rider-hover'},marker);
 const [avatar,,,spriteColumn]=characters.find(([id])=>id===db.journey.avatar)||characters[0];
 if(avatar==='capybara'){
  node('image',{href:'/capybara-ride.webp',x:-66,y:-96,width:132,height:102,preserveAspectRatio:'xMidYMax meet','aria-hidden':'true'},floating);
 }else{
  const crop=node('svg',{x:-62,y:-192,width:124,height:248,viewBox:'0 0 512 1024',overflow:'hidden','aria-hidden':'true'},floating);
  node('image',{href:'/journey-crew.webp',x:-512*spriteColumn,y:0,width:1536,height:1024},crop);
 }
 const place=position=>{const p=track.getPointAtLength(length*position/100);marker.setAttribute('transform',`translate(${p.x} ${p.y-4})`);visited.setAttribute('stroke-dashoffset',length*(1-position/100));};
 const absolute=distance=>test?(state.goal?distance/state.goal*100:0):distance;
 const origin=from===null||from>state.distance?state.position:test?absolute(from):from%100;
 const delta=from===null?0:absolute(state.distance)-absolute(from);
 if(!motion||delta<=0){place(state.position);return;}
 let began;const animate=t=>{if(!document.getElementById('journey')||document.getElementById('journey').classList.contains('hidden'))return;began??=t;const progress=Math.min(1,(t-began)/2200),eased=1-Math.pow(1-progress,3),position=origin+delta*eased;place(progress===1?state.position:test?position:position%100);if(progress<1)frame=requestAnimationFrame(animate);};frame=requestAnimationFrame(animate);
}
