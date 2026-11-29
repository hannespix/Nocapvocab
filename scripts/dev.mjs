import {createServer} from 'node:http';
import worker from '../dist/server/index.js';
const port=Number(process.env.PORT||4173);
createServer(async(req,res)=>{try{const origin='http://'+req.headers.host;const chunks=[];for await(const c of req)chunks.push(c);const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});const response=await worker.fetch(request,{}, {waitUntil:p=>p.catch(()=>{})});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch{res.writeHead(500);res.end('Preview error');}}).listen(port,'0.0.0.0',()=>console.log('Preview ready on '+port));
