import {readFile,writeFile,mkdir,cp,rm,readdir} from 'node:fs/promises';
const assets={};
const types={'.zip':'application/zip','.json':'application/json; charset=utf-8','.webp':'image/webp','.ttf':'font/ttf','.woff2':'font/woff2','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'};
async function collectAssets(directory, prefix='') {
 for(const entry of await readdir(directory,{withFileTypes:true})) {
  const name=prefix+entry.name;
  if(entry.isDirectory()){await collectAssets(directory+'/'+entry.name,name+'/');continue;}
  const ext=name.slice(name.lastIndexOf('.'));if(!types[ext])continue;
  assets['/'+name]={body:(await readFile(directory+'/'+entry.name)).toString('base64'),type:types[ext]};
 }
}
await collectAssets('public');
for(const [url,file,type] of [
 ['/vendor/pdf-lib.js','node_modules/pdf-lib/dist/pdf-lib.esm.min.js',types['.js']],
 ['/vendor/pdf-lib-license.txt','node_modules/pdf-lib/LICENSE.md',types['.txt']],
 ['/vendor/fflate.js','node_modules/fflate/esm/browser.js',types['.js']],
 ['/vendor/fflate-license.txt','node_modules/fflate/LICENSE',types['.txt']]
]){
 assets[url]={body:(await readFile(file)).toString('base64'),type};
}
const core=(await readFile('public/learning-core.js','utf8')).replace(/export /g,'');
const account=(await readFile('server/account.js','utf8')).replace("import {migrateDatabase} from '../public/learning-core.js';",'').replace(/export /g,'');
const challenges=(await readFile('server/challenges.js','utf8')).replace(/export /g,'');
const education=(await readFile('server/enrich.js','utf8')).replace("import {cleanEducation} from '../public/learning-core.js';",'').replace(/export /g,'');
const sharingCore=(await readFile('public/test-sharing-core.js','utf8')).replace(/import .*?;\n/g,'').replace(/export /g,'');
const sharing=(await readFile('server/test-shares.js','utf8')).replace(/import .*?;\n/g,'').replace(/export /g,'');
const importFiles=(await readFile('public/import-files.js','utf8')).replace(/export /g,'');
const source=importFiles+'\n'+sharingCore+'\n'+sharing+'\n'+education+'\n'+challenges+'\n'+core+'\n'+account+'\n'+(await readFile('server/index.js','utf8')).replace("import {DOCUMENT_TYPES, DOCUMENT_PAIRS_PER_SECTION, FILE_SIZE_LIMIT} from '../public/import-files.js';",'').replace("import {handleTestShares} from './test-shares.js';",'').replace("import {handleEducation} from './enrich.js';",'').replace("import {handleAccount} from './account.js';",'').replace("import {handleChallenge} from './challenges.js';",'');
await rm('dist',{recursive:true,force:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js','const ASSETS='+JSON.stringify(assets)+';\n'+source);
await cp('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Built Worker with '+Object.keys(assets).length+' public assets.');
