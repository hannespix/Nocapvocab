import {newDatabase,migrateDatabase} from './learning-core.js';
import {apiFetch} from './platform.js';
const GUEST='vocaboo-v3',ACTIVE='vocaboo-active-account';
export class AccountStore{
 constructor(ui,storage=localStorage,network=apiFetch){this.ui=ui;this.storage=storage;this.network=network;this.user=null;this.revision=0;this.dirty=false;this.verified=false;this.saving=false;this.generation=0;this.state=this.read(GUEST)||newDatabase();
  const active=this.raw(ACTIVE);if(active?.id){const cached=this.raw(this.key(active.id));if(cached?.state){try{this.state=migrateDatabase(cached.state);this.user=active;this.revision=cached.revision||0;this.dirty=!!cached.pending;}catch{}}}
 }
 key(id=this.user?.id){return 'vocaboo-account:'+id;}
 raw(key){try{return JSON.parse(this.storage.getItem(key)||'null');}catch{return null;}}
 read(key){const raw=this.raw(key);if(!raw)return null;try{return migrateDatabase(raw);}catch{this.ui.onStatus('error','Die gespeicherten Daten konnten nicht gelesen werden. Bitte eine Sicherung wiederherstellen.');return null;}}
 write(key,value){try{this.storage.setItem(key,JSON.stringify(value));return true;}catch{this.ui.onStatus('error','Der Gerätespeicher ist voll oder gesperrt. Bitte sichere deine Wörter als Datei.');return false;}}
 cache(){if(this.user)this.write(this.key(),{state:this.state,revision:this.revision,pending:this.dirty});else this.write(GUEST,this.state);}
 save(state){this.state=state;this.generation++;this.dirty=!!this.user;this.cache();if(this.user){this.ui.onStatus('pending','Wird gespeichert …');this.schedule();}else this.ui.onStatus('guest','Auf diesem Gerät');}
 schedule(){clearTimeout(this.timer);if(this.verified)this.timer=setTimeout(()=>this.flush(),400);}
 changed(){this.ui.onChange(this.state,this.user);}
 disconnectThisDevice(){
  const id=this.user?.id;
  if(id)this.storage.removeItem(this.key(id));
  this.storage.removeItem(ACTIVE);
  clearTimeout(this.timer);
  this.user=null;this.revision=0;this.verified=false;this.dirty=false;
  this.generation++;
  this.state=this.read(GUEST)||newDatabase();
  this.changed();
  this.ui.onStatus('guest','Auf diesem Gerät');
 }
 async refresh(){if(this.refreshing||this.saving)return;this.refreshing=true;
  try{
   const res=await this.network('/api/account',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(res.status===401){this.verified=false;const hadUser=!!this.user;this.user=null;this.revision=0;this.dirty=false;this.storage.removeItem(ACTIVE);if(hadUser){this.state=this.read(GUEST)||newDatabase();this.changed();}this.ui.onStatus('guest','Auf diesem Gerät');return;}
   if(!res.ok)throw Error('unavailable');const remote=await res.json();if(!remote.authenticated||!remote.user?.id)throw Error('unavailable');
   const same=this.user?.id===remote.user.id;const cached=this.raw(this.key(remote.user.id));this.user=remote.user;this.verified=true;this.write(ACTIVE,this.user);
   if(!same&&cached?.pending){this.state=migrateDatabase(cached.state);this.revision=cached.revision||0;this.dirty=true;}
   else if(!same){this.dirty=false;this.revision=remote.revision;}
   if(!remote.state){
    this.revision=0;if(!this.dirty){const guest=this.read(GUEST)||newDatabase();const useGuest=await this.ui.chooseInitial(guest,remote.user);this.state=useGuest?guest:{...newDatabase(),words:[]};this.dirty=true;this.generation++;}
    this.cache();this.changed();this.ui.onStatus('pending','Konto wird eingerichtet …');
   }else if(this.dirty){
    if(this.revision!==remote.revision){await this.resolve(remote);}else{this.changed();this.ui.onStatus('pending','Änderungen werden übertragen …');}
   }else{const next=migrateDatabase(remote.state);const changed=JSON.stringify(next)!==JSON.stringify(this.state)||!same;this.state=next;this.revision=remote.revision;this.cache();if(changed)this.changed();this.ui.onStatus('saved','Auf allen Geräten gespeichert');}
  }catch{this.verified=false;this.ui.onStatus(this.user?'offline':'error',this.user?'Offline · auf diesem Gerät gesichert':'Kontostatus konnte nicht geladen werden. Bitte im Konto erneut prüfen.');}
  finally{this.refreshing=false;if(this.dirty&&this.verified)this.schedule();}
 }
 async resolve(remote){
  const next=migrateDatabase(remote.state);if(JSON.stringify(next)===JSON.stringify(this.state)){this.revision=remote.revision;this.dirty=false;this.cache();this.ui.onStatus('saved','Auf allen Geräten gespeichert');return;}
  this.ui.onStatus('conflict','Neuer Stand auf einem anderen Gerät');
  const localBackup=JSON.parse(JSON.stringify(this.state));this.write(this.key()+':conflict-backup',{state:localBackup,savedAt:Date.now()});
  const keepLocal=await this.ui.chooseConflict(this.state,next);this.revision=remote.revision;
  if(!keepLocal){this.state=next;this.dirty=false;this.generation++;this.changed();}else this.dirty=true;this.cache();
  this.ui.onStatus(this.dirty?'pending':'saved',this.dirty?'Dein gewählter Stand wird gespeichert …':'Auf allen Geräten gespeichert');
 }
 async flush(){
  if(this.saving||!this.dirty||!this.user||!this.verified)return;this.saving=true;const generation=this.generation,id=this.user.id;let continueSave=false;
  try{
   const res=await this.network('/api/account',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedRevision:this.revision,state:this.state}),signal:AbortSignal.timeout(12000)});
   if(res.status===401){this.verified=false;this.ui.onStatus('offline','Zum Synchronisieren bitte erneut anmelden');return;}
   if(res.status===409){const r=await this.network('/api/account',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const remote=await r.json();if(remote.user?.id!==id){this.verified=false;throw Error();}await this.resolve(remote);continueSave=this.dirty;return;}
   if(!res.ok){const error=await res.json();this.ui.onStatus('error',error.message||'Speichern nicht möglich. Dein Stand bleibt auf diesem Gerät.');return;}
   const result=await res.json();if(this.user?.id!==id)return;this.revision=result.revision;this.dirty=this.generation!==generation;this.cache();continueSave=this.dirty;this.ui.onStatus(this.dirty?'pending':'saved',this.dirty?'Wird gespeichert …':'Auf allen Geräten gespeichert');
  }catch{this.ui.onStatus('offline','Offline · Änderungen auf diesem Gerät gesichert');}
  finally{this.saving=false;if(continueSave)this.schedule();}
 }
}
