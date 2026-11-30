import {rewardMoment} from './reward-copy.js';
import {rewardHaptic} from './platform.js';
let frame,audioContext,canvas,context,particles=[],started=0,lastFrame=0;
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const colors=['#c3ff57','#ff58c4','#5bf5ff','#ad7aff','#ffca5f','#f7edff'];
function stopParticles(){cancelAnimationFrame(frame);particles=[];context?.clearRect(0,0,canvas.width,canvas.height);}
export function applyEffects(preferences){const off=!preferences.motion||reduced();document.documentElement.classList.toggle('effects-off',off);if(off)stopParticles();}
function burst(tier){
 stopParticles();const layer=document.getElementById('confetti');if(!canvas){canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');layer.replaceChildren(canvas);context=canvas.getContext('2d');}if(!context)return;
 const width=window.innerWidth,height=window.innerHeight,ratio=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);canvas.style.width=width+'px';canvas.style.height=height+'px';context.setTransform(ratio,0,0,ratio,0,0);
 const big=tier==='legend',combo=tier==='combo',count=width<600?(big?230:combo?175:125):(big?360:combo?260:190);
 for(let i=0;i<count;i++){
  const jet=i%3!==0,left=i%2===0,angle=jet?(left?-.85:-Math.PI+.85)+(Math.random()-.5)*.8:Math.random()*Math.PI*2,speed=jet?460+Math.random()*480:130+Math.random()*470;
  particles.push({x:jet?(left?width*.03:width*.97):width*.5,y:jet?height*.77:Math.min(height*.34,280),vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed-(jet?40:170),rotation:Math.random()*6.28,spin:(Math.random()-.5)*13,size:5+Math.random()*9,color:colors[i%colors.length],shape:i%5,delay:big&&i>count*.65?.45:Math.random()*.16,life:0});
 }
 started=performance.now();lastFrame=started;
 const draw=now=>{if(document.hidden||reduced()||document.documentElement.classList.contains('effects-off')){stopParticles();return;}const elapsed=(now-started)/1000,dt=Math.min(.035,(now-lastFrame)/1000);lastFrame=now;context.clearRect(0,0,width,height);for(const p of particles){if(elapsed<p.delay)continue;p.life+=dt;p.vy+=420*dt;p.vx*=Math.exp(-.36*dt);p.x+=p.vx*dt;p.y+=p.vy*dt;p.rotation+=p.spin*dt;context.globalAlpha=Math.max(0,Math.min(1,(3.1-p.life)/.75));context.fillStyle=p.color;context.save();context.translate(p.x,p.y);context.rotate(p.rotation);if(p.shape===0){context.beginPath();for(let j=0;j<10;j++){const a=j*Math.PI/5,r=j%2?p.size*.42:p.size;context.lineTo(Math.cos(a)*r,Math.sin(a)*r);}context.closePath();context.fill();}else if(p.shape===1){context.beginPath();context.arc(0,0,p.size*.6,0,Math.PI*2);context.fill();}else{context.fillRect(-p.size/2,-p.size,p.size*Math.cos(p.life*8),p.size*1.8);}context.restore();}context.globalAlpha=1;if(elapsed<3.5)frame=requestAnimationFrame(draw);else stopParticles();};frame=requestAnimationFrame(draw);
}
function playSound(big){try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;audioContext||=new Audio();audioContext.resume().catch(()=>{});const now=audioContext.currentTime,notes=big?[523,659,784,1047]:[659,880,1047];notes.forEach((frequency,i)=>{const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();oscillator.type='triangle';oscillator.frequency.value=frequency;gain.gain.setValueAtTime(0,now+i*.075);gain.gain.linearRampToValueAtTime(.055,now+i*.075+.012);gain.gain.exponentialRampToValueAtTime(.001,now+i*.075+.21);oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start(now+i*.075);oscillator.stop(now+i*.075+.25);});}catch{}}
export function celebrate(points,preferences,options={}){
 const {complete=false,levelUp=false,rankUp='',preview=false,demo=false}=options,big=complete||levelUp||!!rankUp||demo;
 const moment=options.moment||rewardMoment(options);
 if(preferences.rewardSayings||preview){
  const box=document.getElementById('reward'),dialog=document.getElementById('rewarddialog');
  document.getElementById('rewardtext').textContent=preview?'Sound aktiviert':moment.headline;
  document.getElementById('rewardkicker').textContent=preview?'':moment.kicker;
  document.getElementById('rewarddetail').textContent=preview?'':moment.detail;
  document.getElementById('rewardpoints').textContent=preview||demo?'':complete?points+' XP in dieser Runde':'+'+points+' XP';
  box.className='reward hype-reward tier-'+moment.tier;void box.offsetWidth;box.classList.add('pop');if(!dialog.open)dialog.showModal();document.getElementById('rewardcontinue').focus({preventScroll:true});
 }
 if(preferences.haptics)rewardHaptic(big);
 if(preferences.sound)playSound(big);if(preview||!preferences.motion||reduced())return;
 const flash=document.getElementById('hitflash');flash.className='hit-flash tier-'+moment.tier;void flash.offsetWidth;flash.classList.add('hit');burst(moment.tier);
 const exercise=document.querySelector('.exercise');if(exercise){exercise.classList.remove('answer-impact');void exercise.offsetWidth;exercise.classList.add('answer-impact');}
}
if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.hidden)stopParticles();});

const rewardDialog=typeof document!=='undefined'?document.getElementById('rewarddialog'):null;
function dismissReward(){rewardDialog?.close();stopParticles();document.getElementById('reward')?.classList.add('hidden');}
if(rewardDialog){rewardDialog.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();dismissReward();});rewardDialog.addEventListener('cancel',event=>{event.preventDefault();dismissReward();});rewardDialog.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault();});rewardDialog.addEventListener('keyup',event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();dismissReward();}});}
