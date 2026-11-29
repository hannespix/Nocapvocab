import test from 'node:test';
import assert from 'node:assert/strict';
import {compactVerbForms} from '../public/education.js';
test('legacy English person tables stay hidden until the card is updated',()=>{
 assert.deepEqual(compactVerbForms({version:2,forms:Array(8).fill({label:'present',text:'I go'})},'en'),[]);
});
test('three irregular principal forms are shown and regular English tables stay hidden',()=>{
 const forms=[{label:'Base form',text:'go'},{label:'Past simple',text:'went'},{label:'Past participle',text:'gone'}];
 assert.deepEqual(compactVerbForms({version:3,verbType:'irregular',forms},'en'),forms);
 assert.deepEqual(compactVerbForms({version:3,verbType:'regular',forms},'en'),[]);
 assert.equal(compactVerbForms({version:3,forms:Array(9).fill({label:'je',text:'vais'})},'fr').length,6);
});
