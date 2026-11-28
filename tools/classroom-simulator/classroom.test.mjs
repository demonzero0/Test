import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep,basename} from 'node:path';
import {SQLiteClassroomStore,D1ClassroomStore} from './classroom-store.mjs';
import {ClassroomService} from './classroom-service.mjs';
import {CURRICULUM} from './curriculum.mjs';
import {checkpointBank} from './checkpoint-bank.mjs';
import {createClassroomHandler} from './classroom-api.mjs';
import {classroomAuth} from './classroom-auth.mjs';
import {NotionProgressProjector,flushProgressProjection,PROGRESS_START,PROGRESS_END} from './progress-projection.mjs';
import {startClassroomServer} from './classroom-server.mjs';
import {createClassroomRuntime} from './classroom-runtime.mjs';
const secret='synthetic-test-session-secret-32-characters';
const learnerCode='synthetic-learner-access-code-for-tests';
const reviewerCode='synthetic-reviewer-access-code-for-tests';
const owner='learner',reviewer={id:'mentor',role:'reviewer'};
const origin='https://classroom.example.invalid';
const bank=id=>checkpointBank(id==='azure-storage-investigation'?'azure-storage-access':id,{pick:()=>0});
const azureOutput={layer:'authorization',role:'Storage Blob Data Reader',scope:'container',changedLayer:'dns-network'};
const evidenceText='Independent evidence: I inspected the relevant permissions, separated DNS from authorization, and validated the allowed and denied operations against the stated requirements.';
async function fixture(options={}){
  const dir=await mkdtemp(join(tmpdir(),'classroom-check-'));
  const store=new SQLiteClassroomStore(join(dir,'progress.db'),options.storeOptions);
  let now=1800000000000;
  const service=new ClassroomService({store,secret,bank,now:()=>now,...options.serviceOptions});
  return {store,service,dir,advance:ms=>{now+=ms;},async cleanup(){await store.close();const target=resolve(dir);if(!target.startsWith(resolve(tmpdir())+sep)||!basename(target).startsWith('classroom-check-'))throw new Error('Unsafe test cleanup');await rm(target,{recursive:true,force:true});}};
}
async function graded(f,id='azure-storage-access',{miss=[],assistance='independent'}={}){
  const started=await f.service.start({owner,checkpointId:id,assistance});
  const definition=bank(id);
  const answers=Object.fromEntries(definition.questions.map(q=>[q.id,miss.includes(q.id)?[(q.correct[0]+1)%q.options.length]:q.correct]));
  const submitted=await f.service.complete({owner,token:started.token,answers,explicitSubmit:true});
  const saved=await f.service.record({owner,receipt:submitted.receipt});
  return {started,answers,submitted,saved};
}
async function evidence(f,g,{output=azureOutput,requestId='evidence-request-1',assistance='independent'}={}){
  return f.service.submitEvidence({owner,checkpointId:g.started.checkpointId,attemptId:g.saved.id,requestId,output,artifactUrl:'https://github.com/example/synthetic-evidence/commit/1234567',explanation:evidenceText,changedAnswer:evidenceText,assistance});
}
function reviewInput(e,def=CURRICULUM[0]){
  return {reviewer,owner,evidenceId:e.id,requestId:'review-request-'+e.id,checks:Object.fromEntries(def.practical.requiredChecks.map(k=>[k,true])),objectiveRatings:Object.fromEntries(def.objectives.map(k=>[k,2])),explanationRating:2,changedTaskRating:2,notes:'Inspected synthetic evidence and independently observed the changed-case explanation. All essential requirements were correctly demonstrated.'};
}
async function api(handler,body,{actor={id:owner,owner,role:'learner'},headers={origin},method='POST'}={}){
  const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(v){this.statusCode=v;return this;},json(v){this.body=v;return this;}};
  await handler({method,headers,body,actor},res);return res;
}
test('legacy scores and prepared lessons never grant pilot mastery',async()=>{
  const f=await fixture({storeOptions:{initial:{attempts:{},records:{legacy:{id:'self-reported-001',mode:'advanced',score:1000,source:'User-reported'}}}}});
  try{const p=await f.service.progress(owner);assert.equal(p.verified,0);assert.equal(p.activeCheckpoints,2);assert.ok(p.checkpoints.every(c=>c.latestIndependentScore===null));assert.equal(p.checkpoints.find(c=>c.id==='model-integration').gate,'locked');}finally{await f.cleanup();}
});
test('knowledge grading hides keys, ignores client totals and requires practical understanding',async()=>{
  const f=await fixture();
  try{
    const g=await graded(f,'azure-storage-access',{miss:['storage-role','storage-hostname']});
    assert.equal(g.saved.score,800);assert.equal(g.saved.knowledge.passed,true);
    const encoded=JSON.stringify(g.started);assert.ok(!encoded.includes('"correct"')&&!encoded.includes('"solutions"')&&!encoded.includes('"explanation"'));
    let p=await f.service.progress(owner);assert.equal(p.verified,0);assert.equal(p.checkpoints[0].status,'In Progress');
    const e=await evidence(f,g);p=await f.service.progress(owner);assert.equal(e.machineCheck.passed,true);assert.equal(p.checkpoints[0].status,'Completed');assert.equal(p.verified,0);
    await assert.rejects(()=>f.service.reviewEvidence({...reviewInput(e),reviewer:{id:owner,role:'learner'}}),/Reviewer/);
    const r=await f.service.reviewEvidence(reviewInput(e));assert.equal(r.passed,true);
    p=await f.service.progress(owner);assert.equal(p.verified,1);assert.equal(p.checkpoints[0].status,'Verified');
  }finally{await f.cleanup();}
});
test('high aggregate scores cannot compensate for a critical safety failure',async()=>{
  const f=await fixture();
  try{const g=await graded(f,'azure-storage-access',{miss:['storage-secret']});assert.equal(g.saved.score,900);assert.equal(g.saved.knowledge.passed,false);await assert.rejects(()=>evidence(f,g),/Pass an independent/);}finally{await f.cleanup();}
});
test('assisted knowledge and a guided practical remain separate from independent mastery',async()=>{
  const f=await fixture();
  try{
    const assisted=await graded(f,'azure-storage-access',{assistance:'hint'});
    assert.equal(assisted.saved.score,1000);assert.equal(assisted.saved.knowledge.passed,false);
    assert.equal((await f.service.progress(owner)).checkpoints[0].latestIndependentScore,null);
    const independent=await graded(f);
    const e=await evidence(f,independent,{assistance:'guided'});
    assert.equal((await f.service.reviewEvidence(reviewInput(e))).passed,false);
    assert.equal((await f.service.progress(owner)).verified,0);
  }finally{await f.cleanup();}
});
test('incorrect output or incomplete concept understanding cannot be approved into mastery',async()=>{
  const f=await fixture();
  try{
    const g=await graded(f);
    const incorrect=await evidence(f,g,{output:{...azureOutput,scope:'subscription'}});
    assert.equal((await f.service.reviewEvidence(reviewInput(incorrect))).passed,false);
    const correct=await evidence(f,g,{requestId:'evidence-request-2'});
    const input=reviewInput(correct);input.objectiveRatings['azure.private-networking']=1;
    assert.equal((await f.service.reviewEvidence(input)).passed,false);
    assert.equal((await f.service.progress(owner)).verified,0);
  }finally{await f.cleanup();}
});
test('only server-verified prerequisites open a dependent checkpoint, including direct API calls',async()=>{
  const catalog=structuredClone(CURRICULUM);catalog[2]={...structuredClone(catalog[0]),id:'azure-storage-investigation',prerequisites:['azure-storage-access']};
  const f=await fixture({serviceOptions:{catalog}});
  try{
    await assert.rejects(()=>f.service.start({owner,checkpointId:'azure-storage-investigation',assistance:'independent'}),/Prerequisite/);
    const g=await graded(f),e=await evidence(f,g);await f.service.reviewEvidence(reviewInput(e));
    const next=await f.service.start({owner,checkpointId:'azure-storage-investigation',assistance:'independent'});assert.equal(next.questions.length,10);
    const p=await f.service.progress(owner);assert.equal(p.checkpoints.find(c=>c.id==='operations-inventory').gate,'open');
  }finally{await f.cleanup();}
});
test('partial answers, expiry, abandonment and forged ownership do not grant credit',async()=>{
  const f=await fixture();
  try{
    const a=await f.service.start({owner,checkpointId:'azure-storage-access',assistance:'independent'});
    await assert.rejects(()=>f.service.complete({owner,token:a.token,answers:{},explicitSubmit:true}),/Incomplete/);
    await assert.rejects(()=>f.service.resume({owner:'another-user',token:a.token}),/owner/);
    f.advance(26*60000);
    const answers=Object.fromEntries(bank('azure-storage-access').questions.map(q=>[q.id,q.correct]));
    const expired=await f.service.complete({owner,token:a.token,answers,explicitSubmit:true});assert.equal(expired.excluded,true);
    const b=await f.service.start({owner,checkpointId:'azure-storage-access',assistance:'independent'});
    await f.service.abandon({owner,token:b.token});await assert.rejects(()=>f.service.complete({owner,token:b.token,answers,explicitSubmit:true}),/not in progress/);
    assert.equal((await f.service.progress(owner)).verified,0);
  }finally{await f.cleanup();}
});
test('drafts and original deadlines resume from the server for a second client',async()=>{
  const f=await fixture();
  try{
    const a=await f.service.start({owner,checkpointId:'azure-storage-access',assistance:'independent'});
    await f.service.saveDraft({owner,token:a.token,answers:{[a.questions[0].id]:[2]},position:2});
    f.advance(60000);
    const b=await f.service.active({owner});
    assert.equal(b.deadline,a.deadline);assert.equal(b.id,a.id);assert.equal(b.draft.position,2);assert.equal(b.draft.answers[a.questions[0].id][0],2);
    assert.equal(await f.service.active({owner:'unrelated-owner'}),null);
  }finally{await f.cleanup();}
});
test('conflicting evidence replay is rejected and concurrent retries create one review and verification',async()=>{
  const f=await fixture();
  try{
    const g=await graded(f),e=await evidence(f,g);
    const duplicate=await evidence(f,g);assert.equal(duplicate.id,e.id);
    await assert.rejects(()=>evidence(f,g,{output:{scope:'changed'}}),/already used/);
    const r=await Promise.all([f.service.reviewEvidence(reviewInput(e)),f.service.reviewEvidence(reviewInput(e))]);
    assert.equal(r[0].id,r[1].id);
    const exported=await f.service.export(owner);assert.equal(exported.reviews.length,1);assert.equal(exported.verifications.length,1);
  }finally{await f.cleanup();}
});
test('storage failure rolls back final recording; the same receipt recovers once after reload',async()=>{
  const f=await fixture();
  try{
    const a=await f.service.start({owner,checkpointId:'azure-storage-access',assistance:'independent'});
    const answers=Object.fromEntries(bank('azure-storage-access').questions.map(q=>[q.id,q.correct]));
    const s=await f.service.complete({owner,token:a.token,answers,explicitSubmit:true});
    const original=f.store.transaction.bind(f.store);let fail=true;
    f.store.transaction=fn=>original(db=>{const value=fn(db);if(fail&&Object.keys(db.records).length){fail=false;throw new Error('Synthetic commit failure');}return value;});
    await assert.rejects(()=>f.service.record({owner,receipt:s.receipt}),/Synthetic/);
    assert.equal((await f.service.export(owner)).records.length,0);
    const restored=await f.service.active({owner});assert.equal(restored.state,'pending-save');
    const results=await Promise.all([f.service.record({owner,receipt:restored.receipt}),f.service.record({owner,receipt:s.receipt})]);
    assert.ok(results.every(r=>r.saved));assert.equal((await f.service.export(owner)).records.length,1);
  }finally{await f.cleanup();}
});
test('fixture reports, code review and an independent change gate Module 1',async()=>{
  const f=await fixture();
  try{
    const g=await graded(f,'operations-inventory');
    const output={missingOwners:['lab-worker','lab-storage','lab-logs','lab-recovery'],openIncidents:[{resourceId:1,openIncidents:1},{resourceId:2,openIncidents:2},{resourceId:3,openIncidents:0},{resourceId:4,openIncidents:0},{resourceId:6,openIncidents:0},{resourceId:7,openIncidents:1},{resourceId:9,openIncidents:0}]};
    const e=await evidence(f,g,{output});assert.equal(e.machineCheck.passed,true);
    assert.equal((await f.service.reviewEvidence(reviewInput(e,CURRICULUM[1]))).passed,true);
    const p=await f.service.progress(owner);assert.equal(p.checkpoints[1].status,'Verified');assert.deepEqual(p.checkpoints.find(c=>c.id==='model-integration').blockedBy,[]);assert.equal(p.checkpoints.find(c=>c.id==='model-integration').gate,'content-in-preparation');
  }finally{await f.cleanup();}
});
test('a fresh server process reads persisted verification without seeding or regrading',async()=>{
  const f=await fixture();let reopened;
  try{
    const g=await graded(f),e=await evidence(f,g);await f.service.reviewEvidence(reviewInput(e));
    await f.store.close();
    reopened=new SQLiteClassroomStore(join(f.dir,'progress.db'));
    const service=new ClassroomService({store:reopened,secret,bank});
    assert.equal((await service.progress(owner)).verified,1);
    assert.equal((await service.export(owner)).records.length,1);
  }finally{if(reopened)await reopened.close();await f.cleanup();}
});
test('comparison and retention use comparable independent records without erasing historical verification',async()=>{
  const f=await fixture();
  try{
    await graded(f,'azure-storage-access',{miss:['storage-role','storage-hostname','storage-rbac-fix']});f.advance(1000);
    const g=await graded(f),e=await evidence(f,g);await f.service.reviewEvidence(reviewInput(e));
    f.advance(8*86400000);
    await graded(f,'azure-storage-access',{miss:['storage-role','storage-hostname']});
    const row=(await f.service.progress(owner)).checkpoints[0];
    assert.equal(row.firstIndependentScore,700);assert.equal(row.latestIndependentScore,800);assert.equal(row.scoreChange,100);assert.equal(row.status,'Verified');assert.ok(row.reviewDue.every(x=>x.due));
  }finally{await f.cleanup();}
});
test('API derives identity from authentication and refuses forged reviewer fields or client score claims',async()=>{
  const f=await fixture();
  try{
    const handler=createClassroomHandler({service:f.service,origin,authenticate:req=>req.actor});
    assert.equal((await api(handler,{action:'progress'},{actor:null})).statusCode,401);
    assert.equal((await api(handler,{action:'progress'},{headers:{origin:'https://elsewhere.invalid'}})).statusCode,403);
    const spoof=await api(handler,{action:'reviewQueue',reviewer:{role:'reviewer'},role:'reviewer',owner:'another-user'});assert.equal(spoof.statusCode,403);
    const a=(await api(handler,{action:'start',checkpointId:'azure-storage-access',assistance:'independent',owner:'another-user'})).body;
    const answers=Object.fromEntries(bank('azure-storage-access').questions.map(q=>[q.id,[(q.correct[0]+1)%4]]));
    const submitted=(await api(handler,{action:'complete',token:a.token,answers,explicitSubmit:true,score:1000,earned:10,total:10})).body;
    const recorded=(await api(handler,{action:'record',receipt:submitted.receipt})).body;
    assert.equal(recorded.score,0);assert.equal(recorded.knowledge.passed,false);
    assert.equal((await f.service.export('another-user')).records.length,0);
  }finally{await f.cleanup();}
});
test('auth cookies expire, reject tampering and keep reviewer privilege separate',()=>{
  let now=0;const auth=classroomAuth({secret,learnerCode,reviewerCode,secure:false,now:()=>now});
  const login=auth.login(learnerCode);assert.ok(login.cookie.includes('HttpOnly')&&login.cookie.includes('SameSite=Strict'));assert.equal(auth.authenticate({headers:{cookie:login.cookie}}).role,'learner');
  const forged=login.cookie.replace('classroom_session=','classroom_session=changed');assert.equal(auth.authenticate({headers:{cookie:forged}}),null);
  assert.equal(auth.login('wrong'),null);assert.equal(auth.authenticate({headers:{cookie:auth.login(reviewerCode).cookie}}).role,'reviewer');
  now=7*3600000;assert.equal(auth.authenticate({headers:{cookie:login.cookie}}),null);
});
test('Notion reporting handles a lost response idempotently and preserves unrelated page content',async()=>{
  const f=await fixture();
  try{
    await graded(f);
    let markdown='Original notes\n'+PROGRESS_START+'\nProgress record: 0\nNot assessed\n'+PROGRESS_END+'\nChild pages remain here',writes=0,lose=true;
    const projector=new NotionProgressProjector({token:'synthetic-notion-token',pageId:'synthetic-page',fetcher:async(url,options)=>{
      if(options.method==='GET')return {ok:true,json:async()=>({markdown,truncated:false})};
      const change=JSON.parse(options.body).update_content.content_updates[0];assert.ok(markdown.includes(change.old_str));markdown=markdown.replace(change.old_str,change.new_str);writes++;
      if(lose){lose=false;throw new Error('Synthetic lost response');}
      return {ok:true,json:async()=>({})};
    }});
    assert.equal((await flushProgressProjection({store:f.store,owner,projector})).status,'synced');
    assert.equal(writes,1);assert.ok(markdown.startsWith('Original notes')&&markdown.endsWith('Child pages remain here'));
    assert.equal((markdown.match(/## Simulator progress/g)||[]).length,1);
    const exported=await f.service.export(owner);assert.equal(exported.records.length,1);
  }finally{await f.cleanup();}
});
test('Notion failure leaves a retryable projection without revoking saved progress',async()=>{
  const f=await fixture();
  try{
    const g=await graded(f),e=await evidence(f,g);await f.service.reviewEvidence(reviewInput(e));
    const result=await flushProgressProjection({store:f.store,owner,projector:{project:async()=>{throw new Error('Synthetic outage');}}});
    assert.equal(result.status,'pending');assert.equal((await f.service.progress(owner)).verified,1);
  }finally{await f.cleanup();}
});
test('shared store compare-and-swap retries concurrent updates instead of losing a record',async()=>{
  let cell={revision:0,payload:JSON.stringify({attempts:{},records:{}})};
  const fetcher=async(url,options)=>{
    const {sql,params}=JSON.parse(options.body);
    let results;
    if(sql.startsWith('SELECT'))results=[{...cell}];
    else if(params[1]===cell.revision){cell={revision:cell.revision+1,payload:params[0]};results=[{revision:cell.revision}];}
    else results=[];
    return {ok:true,json:async()=>({success:true,result:[{success:true,results}]})};
  };
  const a=new D1ClassroomStore({accountId:'synthetic-account',databaseId:'synthetic-db',token:'synthetic-token',fetcher});
  const b=new D1ClassroomStore({accountId:'synthetic-account',databaseId:'synthetic-db',token:'synthetic-token',fetcher});
  await Promise.all([a.transaction(db=>{db.records.a={id:'a'};return 'a';}),b.transaction(db=>{db.records.b={id:'b'};return 'b';})]);
  assert.deepEqual(Object.keys(JSON.parse(cell.payload).records).sort(),['a','b']);
});
test('hosted runtime fails closed instead of treating ephemeral disk as shared storage',()=>{
  assert.throws(()=>createClassroomRuntime({origin:'https://classroom.example.invalid',hosted:true,store:'sqlite',dataFile:'unused.db',secret,learnerCode,reviewerCode}),/shared durable/);
});
test('real HTTP flow survives a new client cookie and refuses secret or source-file routes',async t=>{
  const f=await fixture();let app;
  try{
    app=await startClassroomServer({port:0,store:'sqlite',dataFile:join(f.dir,'http.db'),secret,learnerCode,reviewerCode});
    const call=async(path,body,cookie)=>{const r=await fetch(app.origin+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:app.origin,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')};};
    assert.equal((await call('/api/classroom',{action:'progress'})).status,401);
    const login=await call('/api/session',{accessCode:learnerCode});assert.equal(login.status,200);
    const started=await call('/api/classroom',{action:'start',checkpointId:'operations-inventory',assistance:'independent'},login.cookie);assert.equal(started.status,200);
    const a=started.data;
    await call('/api/classroom',{action:'draft',token:a.token,answers:{[a.questions[0].id]:[1]},position:1},login.cookie);
    const secondLogin=await call('/api/session',{accessCode:learnerCode});
    const restored=await call('/api/classroom',{action:'active'},secondLogin.cookie);
    assert.equal(restored.data.id,a.id);assert.equal(restored.data.deadline,a.deadline);assert.equal(restored.data.draft.position,1);
    for(const path of ['/checkpoint-bank.mjs','/classroom-store.mjs','/../classroom.db'])assert.equal((await fetch(app.origin+path)).status,404);
    const page=await fetch(app.origin+'/progress');assert.equal(page.status,200);assert.ok((await page.text()).includes('Your next clear step.'));
  }catch(error){
    if(error.cause?.code==='EACCES'){t.skip('Execution environment blocks loopback connections; browser routing and API integration are checked separately.');}
    else throw error;
  }finally{if(app)await app.close();await f.cleanup();}
});
