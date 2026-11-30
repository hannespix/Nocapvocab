import test from 'node:test';
import assert from 'node:assert/strict';
import {preferredVoice,voicePreview} from '../public/pronunciation.js';
import {handlePronunciation,pronunciationRequest} from '../server/pronunciation.js';

test('device voices prefer an installed premium voice in the exact locale',()=>{
 const voices=[
  {name:'English robot',lang:'en-GB',localService:true,default:true},
  {name:'Premium US',lang:'en-US',localService:true},
  {name:'Enhanced British',lang:'en-GB',localService:true},
  {name:'Cloud English',lang:'en-GB',localService:false},
  {name:'French French (Premium)',lang:'fr-FR',localService:true},
  {name:'Deutsch',lang:'de-DE',localService:true}
 ];
 assert.equal(preferredVoice(voices,'en').name,'Enhanced British');
 assert.equal(preferredVoice(voices,'fr').name,'French French (Premium)');
 assert.equal(preferredVoice(voices,'de').name,'Deutsch');
 assert.equal(preferredVoice(voices.filter(voice=>!voice.lang.startsWith('fr')),'fr'),null);
 assert.match(voicePreview('fr'),/gare/);
});

test('natural voice uses a fixed language, verbatim input and no OpenAI storage',()=>{
 const body=pronunciationRequest('Ready to go?','en');
 assert.equal(body.store,false);
 assert.equal(body.model,'gpt-audio-1.5');
 assert.equal(body.audio.format,'mp3');
 assert.match(body.messages[0].content,/British English.*UK accent/);
 assert.deepEqual(body.messages[1],{role:'user',content:'Ready to go?'});
 assert.match(pronunciationRequest('École','fr').messages[0].content,/French as spoken in France/);
 assert.match(pronunciationRequest('Schule','de').messages[0].content,/German as spoken in Germany/);
});

const url='https://example.test/api/pronunciation';
const env={DB:{},OPENAI_API_KEY:'test-key'};
const payload={text:'L’école est près de la gare.',language:'fr'};
const send=(data=payload,owner='reader',origin='https://example.test')=>new Request(url,{
 method:'POST',headers:{'Content-Type':'application/json',origin,...(owner?{'oai-authenticated-user-id':owner}:{})},
 body:JSON.stringify(data)
});
const quota=async()=>1;
const mp3=new Uint8Array(70);
mp3.set([73,68,51,4]);
const audio=(transcript=payload.text,data=Buffer.from(mp3).toString('base64'))=>Response.json({
 choices:[{finish_reason:'stop',message:{audio:{data,transcript}}}]
});

test('only authenticated, same-origin, bounded requests may spend voice quota',async()=>{
 let attempts=0;
 const spend=async()=>{attempts++;return 0;};
 for(const [request,status] of [
  [send(payload,''),401],[send(payload,'reader','https://elsewhere.test'),403],
  [send({text:'a'.repeat(501),language:'en'}),400],[send({text:'Word',language:'unknown'}),400],
  [send({text:'https://example.test',language:'en'}),400]
 ])assert.equal((await handlePronunciation(request,env,null,spend)).status,status);
 assert.equal(attempts,0);
 assert.equal((await handlePronunciation(send(),env,null,spend)).status,429);
 assert.equal(attempts,1);
});

test('speech returns MP3 only if the transcript matches the learning text',async t=>{
 const original=globalThis.fetch;
 t.after(()=>globalThis.fetch=original);
 globalThis.fetch=async(destination,options)=>{
  assert.equal(destination,'https://api.openai.com/v1/chat/completions');
  assert.equal(JSON.parse(options.body).messages[1].content,payload.text);
  return audio("L'école est près de la gare!");
 };
 const read=await handlePronunciation(send(),env,null,quota);
 assert.equal(read.status,200);
 assert.equal(read.headers.get('Content-Type'),'audio/mpeg');
 assert.equal(read.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(new Uint8Array(await read.arrayBuffer()),mp3);
 globalThis.fetch=async()=>audio('color');
 assert.equal((await handlePronunciation(send({text:'colour',language:'en'}),env,null,quota)).status,200);
 globalThis.fetch=async()=>audio('Salut. '+payload.text);
 assert.equal((await handlePronunciation(send(),env,null,quota)).status,422);
 globalThis.fetch=async()=>audio(payload.text,'bm8gYXVkaW8=');
 assert.equal((await handlePronunciation(send(),env,null,quota)).status,422);
 globalThis.fetch=async()=>Response.json({error:{type:'unavailable'}},{status:503});
 assert.equal((await handlePronunciation(send(),env,null,quota)).status,503);
});
