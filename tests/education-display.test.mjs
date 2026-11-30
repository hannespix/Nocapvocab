import test from 'node:test';import assert from 'node:assert/strict';import {hasCurrentEducation,monolingualExample,renderEducation} from '../public/education.js';
test('duplicated German example suffix is removed without truncating normal sentence punctuation',()=>{assert.equal(monolingualExample('I learn English at school. – Ich lerne Englisch in der Schule.','Ich lerne Englisch in der Schule.'),'I learn English at school.');assert.equal(monolingualExample('I learn — every day.','Ich lerne jeden Tag.'),'I learn — every day.');assert.equal(monolingualExample('J’apprends le français.','Ich lerne Französisch.'),'J’apprends le français.');});


class TestElement {
 constructor(tag){this.tag=tag;this.children=[];this.textContent='';}
 append(...children){this.children.push(...children);}
 replaceChildren(){this.children=[];}
 setAttribute(){}
 get text(){return [this.textContent,...this.children.map(child=>child.text??child)].join(' ');}
}

test('French word details suppress older foreign-language text until the card is refreshed',t=>{
 const originalDocument=globalThis.document;
 globalThis.document={
  createElement:tag=>new TestElement(tag),
  createElementNS:(_namespace,tag)=>new TestElement(tag),
 };
 t.after(()=>{if(originalDocument)globalThis.document=originalDocument;else delete globalThis.document;});
 const container=new TestElement('div'),speak=()=>{};
 const oldCard={version:3,explanationLanguage:'fr',partOfSpeech:'noun',explanation:'Bread is food.',
  explanationDe:'Brot ist ein Lebensmittel.',example:'I eat bread.',exampleDe:'Ich esse Brot.',
  memoryTip:'Think of a bakery.',forms:[{label:'Plural',text:'breads'}]};
 assert.equal(hasCurrentEducation({language:'fr',education:oldCard}),false);
 for(const explanationLanguage of ['fr','en']){
  renderEducation(container,{...oldCard,explanationLanguage},'fr',speak);
  assert.doesNotMatch(container.text,/Bread is food|I eat bread|Think of a bakery|breads/);
  assert.match(container.text,/Brot ist ein Lebensmittel/);
 }
 const french={...oldCard,explanationLocale:'fr-FR',partOfSpeech:'nom masculin',explanation:'Le pain se mange.',
  example:'Je mange du pain.',memoryTip:'Pense à la boulangerie.',forms:[]};
 assert.equal(hasCurrentEducation({language:'fr',education:french}),true);
 renderEducation(container,french,'fr',speak);
 assert.match(container.text,/Le pain se mange/);
 assert.match(container.text,/Je mange du pain/);
 assert.match(container.text,/Pense à la boulangerie/);
});
