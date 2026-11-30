import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeAccountState} from '../public/account-merge.js';
import {migrateDatabase, newDatabase, newMastery, newWord, switchLearningLanguage} from '../public/learning-core.js';
import {removeCollectionWords} from '../public/word-management.js';

function withEnglishRound() {
 const db=newDatabase();
 const [word]=db.words;
 db.words.push(newWord('bonjour','Guten Tag','École','fr'));
 const items=[{id:word.id,from:'de'}];
 db.tests.push({id:'english-test',language:'en',name:'English test',wordIds:[word.id]});
 Object.assign(db.settings,{target:'test',testId:'english-test',mode:'type'});
 db.session={language:'en',items,index:0,results:[],testId:'english-test',testName:'English test',mode:'type',mastery:newMastery(items)};
 return migrateDatabase(db);
}

test('two open rounds keep their answers, test and mode across language changes and reload',()=>{
 const db=withEnglishRound();
 const english=db.session;
 const [item]=english.items;
 english.results.push({id:item.id,correct:true,answer:'apple'});
 english.mastery.attempts=1;
 switchLearningLanguage(db,'fr');
 assert.equal(db.session,null);
 assert.equal(db.settings.target,'everyday');
 assert.equal(removeCollectionWords(db,[item.id]),null);
 const frenchItem={id:db.words.at(-1).id,from:'en'};
 db.session={language:'fr',items:[frenchItem],index:0,results:[{id:frenchItem.id,correct:true}],mode:'choice'};
 const restored=migrateDatabase(JSON.parse(JSON.stringify(db)));
 assert.equal(restored.session.language,'fr');
 switchLearningLanguage(restored,'en');
 assert.deepEqual(restored.session,english);
 assert.equal(restored.settings.testId,'english-test');
 assert.equal(restored.settings.mode,'type');
 assert.equal(restored.settings.testPractice,'mastery');
 restored.session=null;
 switchLearningLanguage(restored,'fr');
 assert.equal(restored.session.results[0].id,frenchItem.id);
 assert.deepEqual(restored.pausedSessions,{});
});

test('switching language on one device and answering on another merge without a round conflict',async()=>{
 const base=withEnglishRound();
 const local=structuredClone(base),remote=structuredClone(base);
 switchLearningLanguage(local,'fr');
 const id=remote.session.items[0].id;
 remote.session.results.push({id,correct:true,answer:'apple'});
 remote.session.mastery.attempts=1;
 const merged=await mergeAccountState(base,local,remote,()=>assert.fail('Language switch should not conflict with an answer'));
 assert.equal(merged.settings.language,'fr');
 assert.equal(merged.session,null);
 assert.deepEqual(merged.pausedSessions.en.results,remote.session.results);
 assert.equal(merged.pausedSessions.en.mastery.attempts,1);
});
