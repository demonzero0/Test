import {mkdir,readFile,writeFile,rename,unlink,rmdir,open} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Local review/test adapter ONLY. Never use a Vercel function's ephemeral disk
// for authoritative scores. A production adapter must implement this contract
// using a shared durable store with atomic transactions and a unique attempt ID.
export class LocalReviewStore{
  constructor(file,{seed={attempts:{},records:{}},lockTimeoutMs=5000}={}){this.file=resolve(file);this.lock=this.file+'.lock';this.seed=structuredClone(seed);this.timeout=lockTimeoutMs}
  async transaction(fn){
    await mkdir(dirname(this.file),{recursive:true});const until=Date.now()+this.timeout;let acquired=false,temp;
    try{
      while(!acquired){try{await mkdir(this.lock);acquired=true}catch(e){if(e.code!=='EEXIST')throw e;if(Date.now()>=until)throw new Error('Review store is locked; no result was changed');await wait(10)}}
      let db;try{db=JSON.parse(await readFile(this.file,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;db=structuredClone(this.seed)}
      if(!db.attempts||!db.records)throw new Error('Invalid review store');
      const result=await fn(db);temp=this.file+'.'+randomUUID()+'.tmp';
      await writeFile(temp,JSON.stringify(db),{encoding:'utf8',mode:0o600});
      const handle=await open(temp,'r+');try{await handle.sync()}finally{await handle.close()}
      await rename(temp,this.file);temp=null;return structuredClone(result);
    }finally{
      if(temp)await unlink(temp).catch(()=>{});
      if(acquired)await rmdir(this.lock);
    }
  }
}
