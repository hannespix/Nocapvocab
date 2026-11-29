import {readFile,writeFile} from 'node:fs/promises';
const hosting=JSON.parse(await readFile('.openai/hosting.json','utf8'));
await writeFile('release-provenance.json',JSON.stringify({repository:process.env.GITHUB_REPOSITORY,commit:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,project_id:hosting.project_id,website:'https://nocapvocab.pixer.chatgpt.site',deployed:false},null,2)+'\n');
