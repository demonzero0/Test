import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join,sep} from 'node:path';
import {AttemptService} from './attempt-core.mjs';
import {LocalReviewStore} from './review-store.mjs';
import {createReviewHandler} from './review-api.mjs';
import {additions,BANK_VERSION} from './bank-additions.mjs';
const origin='https://isolated-review.invalid';
async function request(handler,body,{headers={origin,'x-simulator-key':'fixture-access'},method='POST'}={}){let status=200,data;const res={setHeader(){},status(n){status=n;return this},json(value){data=value;return this}};await handler({method,headers,body},res);return {status,data}}
test('API -> real isolated durable store -> history: client totals ignored, duplicates once',async()=>{
 const dir=await mkdtemp(join(import.meta.dirname,'az104-api-fixture-'));
 try{
  const file=join(dir,'records.json'),service=new AttemptService({store:new LocalReviewStore(file),secret:'isolated-api-fixture-secret-over-thirty-two',now:()=>100000});
  const handler=createReviewHandler({service,origin,bank:async()=>({version:BANK_VERSION,questions:additions}),authenticate:async req=>req.headers['x-simulator-key']==='fixture-access'?'fixture-owner':null});
  const start=await request(handler,{action:'start',mode:'weak',feedback:'exam',questions:[]});assert.equal(start.status,200);assert.equal(start.data.questions.length,4);
  assert.equal((await request(handler,{action:'complete',token:start.data.token,explicitSubmit:true,earned:1000,total:1000})).status,400);
  const answers={'aci-retry-01':[1],'aca-limits-01':['1','4'],'bicep-existing-01':["resourceGroup('rg-shared')",'Reference archive01 without redeploying it'],'backup-restore-01':[1,2]};
  const complete=await request(handler,{action:'complete',token:start.data.token,explicitSubmit:true,answers,earned:0,total:999});assert.equal(complete.status,200);assert.equal(complete.data.record.earned,7);assert.equal(complete.data.record.score,1000);
  const results=await Promise.all(Array.from({length:8},()=>request(handler,{action:'record',receipt:complete.data.receipt})));
  assert.ok(results.every(r=>r.status===200&&r.data.saved));
  const db=JSON.parse(await readFile(file,'utf8'));assert.equal(Object.keys(db.records).length,1);assert.equal(Object.values(db.records)[0].questionCount,4);
 }finally{if(!dir.startsWith(import.meta.dirname+sep))throw new Error('Unsafe fixture cleanup');await rm(dir,{recursive:true,force:true})}
});
test('API preserves origin and authentication checks; no backend operation on rejection',async()=>{
 let calls=0;const handler=createReviewHandler({service:{},origin,bank:async()=>{calls++;return {}},authenticate:async req=>req.headers['x-simulator-key']==='fixture-access'?'owner':null});
 assert.equal((await request(handler,{action:'start'},{headers:{origin:'https://other.invalid','x-simulator-key':'fixture-access'}})).status,403);
 assert.equal((await request(handler,{action:'start'},{headers:{origin}})).status,401);
 assert.equal((await request(handler,{},{method:'GET'})).status,405);assert.equal(calls,0);
});
test('API rejects oversized payload and unknown actions without exposing secrets',async()=>{
 const handler=createReviewHandler({service:{},origin,bank:async()=>({}),authenticate:async()=> 'owner'});
 assert.equal((await request(handler,{action:'complete',answers:'x'.repeat(250001)})).status,400);
 assert.equal((await request(handler,{action:'mystery'})).status,400);
});
