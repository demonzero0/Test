import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createClassroomRuntime} from './classroom-runtime.mjs';
import {flushProgressProjection} from './progress-projection.mjs';
const args=process.argv.slice(2);
const value=flag=>{const i=args.indexOf(flag);return i<0?null:args[i+1];};
const configPath=value('--config');
if(!configPath)throw new Error('Use --config with the private local Access Settings.json; credentials are never printed.');
const config=JSON.parse(await readFile(resolve(configPath),'utf8'));
config.origin||='http://127.0.0.1:'+(config.port||38431);
const runtime=createClassroomRuntime(config),owner=config.owner||'learner';
try{
  let result;
  if(args[0]==='progress')result=await runtime.service.progress(owner);
  else if(args[0]==='queue')result=await runtime.service.reviewQueue({reviewer:{id:'mentor',role:'reviewer'},owner});
  else if(args[0]==='export')result=await runtime.service.export(owner);
  else if(args[0]==='review'){
    const reviewFile=value('--review-file');if(!reviewFile)throw new Error('Supply a completed review file after inspecting the learner evidence.');
    const review=JSON.parse(await readFile(resolve(reviewFile),'utf8'));
    result=await runtime.service.reviewEvidence({...review,owner,reviewer:{id:'mentor',role:'reviewer'}});
    await flushProgressProjection({store:runtime.store,owner,projector:runtime.projector});
  }else if(args[0]==='sync')result=await flushProgressProjection({store:runtime.store,owner,projector:runtime.projector});
  else throw new Error('Choose progress, queue, export, review or sync');
  const output=value('--output');
  if(output){await writeFile(resolve(output),JSON.stringify(result,null,2)+'\n');console.log('Saved requested classroom record.');}
  else console.log(JSON.stringify(result,null,2));
}finally{await runtime.store.close();}
