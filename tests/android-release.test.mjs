import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

test('Android asset-link generator rejects placeholders without writing trust statements',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ncv-links-'));
 try {
  const script=resolve('scripts/android-assetlinks.mjs');
  const bad=spawnSync(process.execPath,[script,'AA:BB:placeholder'],{cwd:dir});
  assert.equal(bad.status,1);
  const fp=Array(32).fill('AB').join(':');
  const good=spawnSync(process.execPath,[script,fp.toLowerCase(),fp],{cwd:dir});
  assert.equal(good.status,0);
  const links=JSON.parse(await readFile(join(dir,'public/.well-known/assetlinks.json'),'utf8'));
  assert.deepEqual(links[0].target.sha256_cert_fingerprints,[fp]);
  assert.equal(links[0].target.package_name,'de.pix.nocapvocab');
 } finally {await rm(dir,{recursive:true,force:true});}
});

test('install manifest icon dimensions agree with the actual PNG',async()=>{
 const manifest=JSON.parse(await readFile('public/manifest.webmanifest','utf8'));
 for(const icon of manifest.icons.filter(i=>i.type==='image/png')){
  const path=new URL(icon.src,'https://example.test/').pathname;
  const png=await readFile('public'+path);
  assert.equal(icon.sizes,`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
 }
 assert.equal(manifest.name,'NoCapVocab');
});
