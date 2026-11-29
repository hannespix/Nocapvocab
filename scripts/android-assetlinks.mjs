import {writeFile,mkdir} from 'node:fs/promises';
const fingerprints=process.argv.slice(2).map(v=>v.toUpperCase());
if(!fingerprints.length||fingerprints.some(v=>!/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(v))){
 console.error('Usage: npm run android:links -- SHA256_FROM_PLAY_APP_SIGNING [OTHER_SHA256]');process.exit(1);
}
const statements=[{relation:['delegate_permission/common.handle_all_urls'],target:{namespace:'android_app',package_name:'de.pix.nocapvocab',sha256_cert_fingerprints:[...new Set(fingerprints)]}}];
await mkdir('public/.well-known',{recursive:true});
await writeFile('public/.well-known/assetlinks.json',JSON.stringify(statements,null,2)+'\n');
console.log('Asset Links generated. Build and publish the website, then verify the exact Play-signed build.');
