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
 ['/vendor/pdf-text.js','node_modules/pdfjs-dist/build/pdf.min.mjs',types['.js']],
 ['/vendor/pdf-text-worker.js','node_modules/pdfjs-dist/build/pdf.worker.min.mjs',types['.js']],
 ['/vendor/pdf-text-license.txt','node_modules/pdfjs-dist/LICENSE',types['.txt']],
 ['/vendor/fflate.js','node_modules/fflate/esm/browser.js',types['.js']],
 ['/vendor/fflate-license.txt','node_modules/fflate/LICENSE',types['.txt']]
]){
 assets[url]={body:(await readFile(file)).toString('base64'),type};
}
const core=(await readFile('public/learning-core.js','utf8')).replace(/^import .*?;$/gm,'').replace(/export /g,'');
const account=(await readFile('server/account.js','utf8')).replace(/^import .*?;$/gm,'').replace(/export /g,'');
const challenges=(await readFile('server/challenges.js','utf8')).replace(/^import .*?;$/gm,'').replace(/export /g,'');
const education=(await readFile('server/enrich.js','utf8')).replace(/^import \{.*\} from '.*';$/gm,'').replace(/export /g,'');
const sharingCore=(await readFile('public/test-sharing-core.js','utf8')).replace(/import .*?;\n/g,'').replace(/export /g,'');
const sharing=(await readFile('server/test-shares.js','utf8')).replace(/import .*?;\n/g,'').replace(/export /g,'');
const importFiles=(await readFile('public/import-files.js','utf8')).replace(/export /g,'');
const androidSession=(await readFile('server/android-session.js','utf8')).replace(/^export \{.*\};$/gm,'');
const worker=(await readFile('server/index.js','utf8')).replace(/^import \{.*\} from '.*';$/gm,'');
const storyCore=(await readFile('public/story-core.js','utf8')).replace(/export /g,'');
const journeyChapters=(await readFile('server/journey-chapters.js','utf8')).replace(/^import .*?;$/gm,'').replace(/export /g,'');
const pronunciation=(await readFile('server/pronunciation.js','utf8')).replace(/export /g,'');
const source=[pronunciation,storyCore,journeyChapters,importFiles,sharingCore,sharing,education,challenges,core,account,androidSession,worker].join('\n');
await rm('dist',{recursive:true,force:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js','const ASSETS='+JSON.stringify(assets)+';\n'+source);
await cp('.openai/hosting.json','dist/.openai/hosting.json');
await cp('drizzle','dist/.openai/drizzle',{recursive:true});
console.log('Built Worker with '+Object.keys(assets).length+' public assets.');
