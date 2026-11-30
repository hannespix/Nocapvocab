import {mergeAccountState,sameState} from './account-merge.js';
import {newDatabase,migrateDatabase} from './learning-core.js';
import {apiFetch} from './platform.js';
const GUEST='vocaboo-v3',ACTIVE='vocaboo-active-account';
export class AccountStore{
 constructor(ui,storage=localStorage,network=apiFetch){this.ui=ui;this.storage=storage;this.network=network;this.user=null;this.revision=0;this.dirty=false;this.verified=false;this.saving=false;this.generation=0;this.base=null;this.state=this.read(GUEST)||newDatabase();
  const active=this.raw(ACTIVE);if(active?.id){const cached=this.raw(this.key(active.id));if(cached?.state){try{this.state=migrateDatabase(cached.state);this.user=active;this.revision=cached.revision||0;this.dirty=!!cached.pending;this.base=this.dirty&&cached.base?migrateDatabase(cached.base):this.dirty?null:structuredClone(this.state);}catch{}}}
 }
 key(id=this.user?.id){return 'vocaboo-account:'+id;}
 raw(key){try{return JSON.parse(this.storage.getItem(key)||'null');}catch{return null;}}
 read(key){const raw=this.raw(key);if(!raw)return null;try{return migrateDatabase(raw);}catch{this.ui.onStatus('error','Die gespeicherten Daten konnten nicht gelesen werden. Bitte eine Sicherung wiederherstellen.');return null;}}
 write(key,value,quiet=false){try{this.storage.setItem(key,JSON.stringify(value));return true;}catch{if(!quiet)this.ui.onStatus('error','Der Gerätespeicher ist voll oder gesperrt. Bitte sichere deine Wörter als Datei.');return false;}}
 cache(){
  if(!this.user)return this.write(GUEST,this.state);
  const cached={state:this.state,revision:this.revision,pending:this.dirty};
  if(this.dirty&&this.base&&this.write(this.key(),{...cached,base:this.base},true))return true;
  return this.write(this.key(),cached);
 }
 save(state){this.state=state;this.generation++;this.dirty=!!this.user;const saved=this.cache();if(this.user){if(saved)this.ui.onStatus('pending','Wird gespeichert …');this.schedule();}else if(saved)this.ui.onStatus('guest','Auf diesem Gerät gespeichert');}
 schedule(){clearTimeout(this.timer);if(this.verified)this.timer=setTimeout(()=>this.flush(),400);}
 changed(){this.ui.onChange(this.state,this.user);}
 disconnectThisDevice(){
  const id=this.user?.id;
  if(id)this.storage.removeItem(this.key(id));
  this.storage.removeItem(ACTIVE);
  clearTimeout(this.timer);
  this.user=null;this.revision=0;this.verified=false;this.dirty=false;this.base=null;
  this.generation++;
  this.state=this.read(GUEST)||newDatabase();
  this.changed();
  this.ui.onStatus('guest','Auf diesem Gerät');
 }
 async refresh(){if(this.refreshing||this.saving)return;this.refreshing=true;
  try{
   const res=await this.network('/api/account',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(res.status===401){this.verified=false;const hadUser=!!this.user;this.user=null;this.revision=0;this.dirty=false;this.base=null;this.storage.removeItem(ACTIVE);if(hadUser){this.state=this.read(GUEST)||newDatabase();this.changed();}this.ui.onStatus('guest','Auf diesem Gerät');return;}
   if(!res.ok)throw Error('unavailable');const remote=await res.json();if(!remote.authenticated||!remote.user?.id)throw Error('unavailable');
   const same=this.user?.id===remote.user.id;const cached=this.raw(this.key(remote.user.id));this.user=remote.user;this.verified=true;this.write(ACTIVE,this.user);
   if(!same&&cached?.pending){this.state=migrateDatabase(cached.state);this.revision=cached.revision||0;this.dirty=true;this.base=cached.base?migrateDatabase(cached.base):null;}
   else if(!same){this.dirty=false;this.revision=remote.revision;this.base=null;}
   if(!remote.state){
    this.revision=0;this.base=null;if(!this.dirty){const guest=this.read(GUEST)||newDatabase();const useGuest=await this.ui.chooseInitial(guest,remote.user);this.state=useGuest?guest:{...newDatabase(),words:[]};this.dirty=true;this.generation++;}
    this.cache();this.changed();this.ui.onStatus('pending','Konto wird eingerichtet …');
   }else if(this.dirty){
    if(this.revision!==remote.revision){await this.resolve(remote);}else{this.changed();this.ui.onStatus('pending','Änderungen werden übertragen …');}
   }else{const next=migrateDatabase(remote.state);const changed=JSON.stringify(next)!==JSON.stringify(this.state)||!same;this.state=next;this.base=structuredClone(next);this.revision=remote.revision;this.cache();if(changed)this.changed();this.ui.onStatus('saved','Auf allen Geräten gespeichert');}
  }catch{this.verified=false;this.ui.onStatus(this.user?'offline':'error',this.user?'Offline · auf diesem Gerät gesichert':'Kontostatus konnte nicht geladen werden. Bitte im Konto erneut prüfen.');}
  finally{this.refreshing=false;if(this.dirty&&this.verified)this.schedule();}
 }
 conflictBackup(){
  return this.user?this.raw(this.key()+':conflict-backup'):null;
 }
 async resolve(remote){
  const next=migrateDatabase(remote.state);
  if(sameState(next,this.state)){
   this.base=structuredClone(next);this.revision=remote.revision;this.dirty=false;this.cache();return;
  }
  const id=this.user?.id,generation=this.generation;
  this.ui.onStatus('conflict','Lernstände werden zusammengeführt.');
  const local=structuredClone(this.state);
  let hasConflict=false;
  const choose=async conflict=>{
   if(!hasConflict){
    hasConflict=true;
    const savedAt=Date.now();
    if(!this.write(this.key()+':conflict-backup',{state:local,remote:next,savedAt},true)){
     this.write(this.key()+':conflict-backup',{state:local,savedAt});
    }
   }
   return this.ui.chooseEntry?this.ui.chooseEntry(conflict):this.ui.chooseConflict?.(local,next);
  };
  if(!this.base){const savedAt=Date.now();this.write(this.key()+':conflict-backup',{state:local,remote:next,savedAt},true);}
  const merged=await mergeAccountState(this.base,local,next,choose);
  if(this.user?.id!==id||this.generation!==generation)return;
  this.state=merged;
  this.base=structuredClone(next);
  this.revision=remote.revision;
  this.dirty=!sameState(merged,next);
  this.generation++;
  this.cache();
  this.changed();
  this.ui.onStatus(this.dirty?'pending':'saved',this.dirty?'Zusammengeführter Lernstand wird gespeichert …':'Auf allen Geräten gespeichert');
 }
 async flush(){
  if(this.saving||!this.dirty||!this.user||!this.verified)return;this.saving=true;const generation=this.generation,id=this.user.id;let continueSave=false;
  const state=JSON.stringify(this.state);
  try{
   const res=await this.network('/api/account',{method:'PUT',headers:{'Content-Type':'application/json'},body:'{"expectedRevision":'+this.revision+',"state":'+state+'}',signal:AbortSignal.timeout(12000)});
   if(res.status===401){this.verified=false;this.ui.onStatus('offline','Zum Synchronisieren bitte erneut anmelden');return;}
   if(res.status===409){const r=await this.network('/api/account',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const remote=await r.json();if(remote.user?.id!==id){this.verified=false;throw Error();}await this.resolve(remote);continueSave=this.dirty;return;}
   if(!res.ok){const error=await res.json();this.ui.onStatus('error',error.message||'Speichern nicht möglich. Dein Stand bleibt auf diesem Gerät.');return;}
   const result=await res.json();if(this.user?.id!==id)return;this.revision=result.revision;this.base=migrateDatabase(JSON.parse(state));this.dirty=this.generation!==generation;this.cache();continueSave=this.dirty;this.ui.onStatus(this.dirty?'pending':'saved',this.dirty?'Wird gespeichert …':'Auf allen Geräten gespeichert');
  }catch(error){this.ui.onStatus(error.message.includes('Kapazität')?'error':'offline',error.message.includes('Kapazität')?error.message:'Offline · Änderungen auf diesem Gerät gesichert');}
  finally{this.saving=false;if(continueSave)this.schedule();}
 }
}
