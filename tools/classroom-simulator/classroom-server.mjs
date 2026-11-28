import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createClassroomRuntime} from './classroom-runtime.mjs';
import {handleSession} from './classroom-auth.mjs';
const root=dirname(fileURLToPath(import.meta.url));
const files={
  '/':['public/index.html','text/html; charset=utf-8'],
  '/progress':['public/progress.html','text/html; charset=utf-8'],
  '/progress.html':['public/progress.html','text/html; charset=utf-8'],
  '/progress.js':['public/progress.js','text/javascript; charset=utf-8'],
  '/progress.css':['public/progress.css','text/css; charset=utf-8'],
  '/preview-upgrade.js':['public/preview-upgrade.js','text/javascript; charset=utf-8']
};
const legacyHash="'sha256-eCVDmw85pUSSMjT/ktOlKnqM+U2dBW9d/MjjB2kb8wg='";
export async function startClassroomServer(config){
  let runtime;
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' "+legacyHash+"; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    res.status=code=>{res.statusCode=code;return res;};
    res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));return res;};
    try{
      const path=new URL(req.url,'http://127.0.0.1').pathname;
      if(path==='/health')return res.json({status:'ok',storage:runtime.store.kind,pilot:true});
      if(path.startsWith('/api/')){
        const chunks=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>100000)return res.status(413).json({error:'Request is too large'});chunks.push(chunk);}
        req.body=Buffer.concat(chunks).toString('utf8')||'{}';
        if(path==='/api/classroom')return await runtime.handler(req,res);
        if(path==='/api/session')return await handleSession({req,res,auth:runtime.auth,origin:runtime.origin,store:runtime.store});
        return res.status(404).json({error:'Unknown API route'});
      }
      if(req.method!=='GET'&&req.method!=='HEAD')return res.status(405).json({error:'Use GET'});
      const asset=files[path];if(!asset)return res.status(404).json({error:'Page not found'});
      res.setHeader('Content-Type',asset[1]);res.setHeader('Cache-Control','private, no-store');
      const data=await readFile(resolve(root,asset[0]));
      res.end(req.method==='HEAD'?undefined:data);
    }catch{if(!res.writableEnded)res.status(503).json({error:'The classroom could not complete this request. Saved work is preserved.'});}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(config.port??38431,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  try{runtime=createClassroomRuntime({...config,origin,hosted:false});}
  catch(error){await new Promise(r=>server.close(r));throw error;}
  return {server,runtime,origin,async close(){await new Promise(r=>server.close(r));await runtime.store.close();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const configArg=process.argv.indexOf('--config');
  if(configArg<0)throw new Error('Start with the private local classroom configuration; see Start-Classroom.ps1');
  const config=JSON.parse(await readFile(resolve(process.argv[configArg+1]),'utf8'));
  const running=await startClassroomServer(config);
  console.log('Classroom ready: '+running.origin+'/progress');
  let closing=false;
  const close=async()=>{if(closing)return;closing=true;await running.close();process.exit(0);};
  process.on('SIGINT',close);process.on('SIGTERM',close);
}
