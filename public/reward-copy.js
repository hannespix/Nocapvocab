// Original microcopy inspired by researched youth/stream/gaming language.
// Sources and the distinction between 2026 candidates and older slang: REWARD_RESEARCH.md.
export const REWARD_LINES={
 hit:['PEAK!','GUTE KÄSE!','SÜPER!','SITZT, DIGGA!','DAS CRAZY!','W IM CHAT!','CHAT, CLIP DAS!','ABSOLUT CLEAN!','BIG BRAIN!','GG, BRO!','WISSEN GEBUFFT!','LOCKED IN!','AURA AM START!','STABILER MOVE!','VOLL GETROFFEN!','LET’S GO!','VOKABEL GECRAFTET!','SAUBER GELÖST!','WIE EIN PRO!','DAS WAR STARK!','KNOWLEDGE DROP!','EHRENMOVE!','BRAIN MIT AIM!','EINFACH GELIEFERT!'],
 combo:['COMBO, DIGGA!','DU BIST IM FLOW!','ABSOLUT PEAK!','CHAT DREHT DURCH!','BIG BRAIN ENERGY!','DIE SERIE SITZT!','BRAIN AUF NETHERITE!','VOLLER FOKUS!','W NACH W!','SÜPER-KOMBO!','CLEANER RUN!','WISSEN AUF BUFF!'],
 comeback:['COMEBACK!','STARKER CLUTCH!','ZURÜCK IM GAME!','DAS IST DER MOVE!','NEUER TRY. NEUES W!','JETZT SITZT’S!'],
 complete:['GG, GUT GESPIELT!','RUNDE IM KASTEN!','QUEST ERLEDIGT!','STARKER RUN!','GUTE KÄSE, BRO!','WISSEN IM INVENTAR!'],
 perfect:['PERFECT RUN!','VICTORY VOCABULARY!','ALLES RICHTIG, DIGGA!','PEAK PERFORMANCE!','CHAT, ALLES RICHTIG!','FLAWLESS!'],
 level:['LEVEL UP!','NÄCHSTER LEVEL!','UPGRADE, BRO!','DEIN LEVEL STEIGT!'],
 rank:['RANG UP!','NEUER RANG, BRO!','RANK-UP MOMENT!']
};
export function createRewardPicker(random=Math.random){
 const bags=new Map(),previous=new Map();
 const pick=category=>{let bag=bags.get(category);if(!bag?.length){bag=[...REWARD_LINES[category]];for(let i=bag.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}if(bag.at(-1)===previous.get(category)){[bag[0],bag[bag.length-1]]=[bag.at(-1),bag[0]];}bags.set(category,bag);}const line=bag.pop();previous.set(category,line);return line;};
 return ({streak=0,complete=false,perfect=false,comeback=false,levelUp=false,rankUp='',demo=false}={})=>{
  if(demo)return {headline:pick('combo'),kicker:'KONFETTI-CHECK',detail:'Nur zum Anschauen · kein Lernstand verändert',tier:'legend'};
  const category=rankUp?'rank':levelUp?'level':complete?(perfect?'perfect':'complete'):comeback?'comeback':streak>=3?'combo':'hit';
  const sixSeven=category==='combo'&&streak===6;
  return {headline:sixSeven?'SIX SEVEN!':pick(category),kicker:rankUp?'NEUER RANG':levelUp?'LEVEL GESCHAFFT':complete?'RUNDE ABGESCHLOSSEN':streak>=3?streak+' RICHTIGE IN FOLGE':comeback?'ZURÜCK IM FLOW':'RICHTIGE ANTWORT',detail:rankUp|| (sixSeven?streak+' richtig. Wer’s checkt, checkt’s.':complete?'Die Runde ist geschafft.':comeback?'Drangeblieben. Jetzt richtig gelöst.':streak>=3?'Dein Wortschatz läuft heiß.':'Ab in den Wortschatz.'),tier:rankUp||levelUp||complete?'legend':streak>=3||comeback?'combo':'hit'};
 };
}
export const rewardMoment=createRewardPicker();

export const MISTAKE_LINES=['KNAPP AM W VORBEI!','DIE ANTWORT BRAUCHT EIN UPDATE.','DAS WAR EIN UMWEG, BRO.','VOKABEL IM FALSCHEN INVENTAR.','AIM KURZ VERRUTSCHT.','DIE ÜBERSETZUNG HAT GEJUKED.','FAST GEKOCHT. NOCH NICHT GAR.','DIESE ANTWORT IST NOCH IN DER BETA.','CHAT, WIR ÜBEN DAS NOCH.','KLEINER PLOT TWIST.','DAS W HAT SICH GEDUCKT.','PATCH FÜR DEN WORTSCHATZ.'];
let lastMistake=-1;
export function mistakeMoment(random=Math.random){let index=Math.floor(random()*(MISTAKE_LINES.length-1));if(index>=lastMistake)index++;index%=MISTAKE_LINES.length;lastMistake=index;return MISTAKE_LINES[index];}
