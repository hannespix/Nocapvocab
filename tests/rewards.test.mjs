import test from 'node:test';
import assert from 'node:assert/strict';
import {createRewardPicker,REWARD_LINES} from '../public/reward-copy.js';

test('reward bags cover a category before repeating and avoid boundary repeats',()=>{
 const pick=createRewardPicker(()=>.42);
 for(const [category,options] of Object.entries({hit:{},combo:{streak:4},comeback:{comeback:true},complete:{complete:true},perfect:{complete:true,perfect:true},level:{levelUp:true},rank:{rankUp:'Explorer'}})){
  let previous;
  for(let cycle=0;cycle<3;cycle++){
   const seen=new Set();
   for(let i=0;i<REWARD_LINES[category].length;i++){
    const {headline}=pick(options);
    assert.notEqual(headline,previous);assert.ok(REWARD_LINES[category].includes(headline));seen.add(headline);previous=headline;
   }
   assert.equal(seen.size,REWARD_LINES[category].length);
  }
 }
});
test('perfect praise requires an explicitly perfect completed round',()=>{
 const pick=createRewardPicker(()=>0);
 assert.ok(REWARD_LINES.complete.includes(pick({complete:true,perfect:false}).headline));
 assert.ok(REWARD_LINES.perfect.includes(pick({complete:true,perfect:true}).headline));
 assert.ok(REWARD_LINES.hit.includes(pick({perfect:true}).headline));
});
test('rank and level milestones take precedence and comeback is contextual',()=>{
 const pick=createRewardPicker(()=>0);
 const rank=pick({rankUp:'Explorer',levelUp:true,streak:6});
 assert.ok(REWARD_LINES.rank.includes(rank.headline));assert.equal(rank.detail,'Explorer');assert.equal(rank.tier,'legend');
 assert.ok(REWARD_LINES.level.includes(pick({levelUp:true,streak:6}).headline));
 assert.ok(REWARD_LINES.comeback.includes(pick({comeback:true}).headline));
 assert.equal(pick({streak:3}).tier,'combo');
});
test('six-seven cameo keeps the actual count and does not repeat at seven',()=>{
 const pick=createRewardPicker(()=>0);
 const six=pick({streak:6}),seven=pick({streak:7});
 assert.equal(six.headline,'SIX SEVEN!');assert.match(six.kicker,/^6 /);
 assert.notEqual(seven.headline,six.headline);assert.match(seven.kicker,/^7 /);
});
test('preview is clearly marked and separate from earned milestones',()=>{
 const moment=createRewardPicker(()=>0)({demo:true,rankUp:'Explorer',levelUp:true});
 assert.equal(moment.kicker,'KONFETTI-CHECK');assert.match(moment.detail,/kein Lernstand verändert/);assert.equal(moment.tier,'legend');
});
