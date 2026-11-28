import test from 'node:test';
import assert from 'node:assert/strict';
import {AttemptService,statistics} from './attempt-core.mjs';

const question={id:'container',familyId:'container-restart',variantId:'fixture',prompt:'Isolated assistance fixture',type:'single',options:['wrong','correct'],correct:[1],components:[{domain:'compute',skill:'containers.restart-policy'}],explanation:'Fixture explanation'};
function setup(){
  const store={db:{attempts:{},records:{}},async transaction(fn){const next=structuredClone(this.db);const result=await fn(next);this.db=next;return structuredClone(result)}};
  const service=new AttemptService({store,secret:'isolated-assistance-fixture-secret-only',now:()=>1000,id:()=> 'fixture-assistance'});
  return {store,service};
}
const start=(service,feedback='study')=>service.start({owner:'fixture-owner',mode:'weak',feedback,bankVersion:'fixture',questions:[question]});
const feedback=(service,session,answer)=>service.feedback({owner:'fixture-owner',token:session.token,questionId:'container',answer});
const finish=async(service,session)=>{
  const submitted=await service.submit({owner:'fixture-owner',token:session.token,explicitSubmit:true,answers:{container:[1]}});
  return service.record({owner:'fixture-owner',receipt:submitted.receipt});
};

test('corrected study answers retain immutable independent miss and assisted final score',async()=>{
  const {service,store}=setup(),session=await start(service);
  await feedback(service,session,[0]);await feedback(service,session,[1]);
  const saved=await finish(service,session),item=saved.record.items[0];
  assert.equal(saved.record.score,1000);assert.equal(item.assistance,'assisted');
  assert.deepEqual(saved.record.assistedQuestionIds,['container']);
  assert.deepEqual(item.independentEvidence.answer,[0]);assert.equal(item.independentEvidence.earned,0);
  const o=Object.values(saved.history.groups)[0].objectives['compute:containers.restart-policy'];
  assert.equal(o.earned,1);assert.equal(o.independentEarned,0);assert.equal(o.independentAvailable,1);
  assert.equal(o.assistedPresentations,1);assert.equal(o.questionPresentations,1);assert.equal(o.distinctFamilies,1);
  assert.equal(o.evidence,'insufficient evidence');assert.equal(o.masteryClaim,null);
  assert.equal(Object.keys(store.db.records).length,1);
});

test('unassisted exam result has independent evidence without changing grading',async()=>{
  const {service}=setup(),session=await start(service,'exam');
  await assert.rejects(feedback(service,session,[0]),/unavailable in exam/);
  const saved=await finish(service,session),item=saved.record.items[0];
  assert.equal(saved.record.score,1000);assert.deepEqual(saved.record.assistedQuestionIds,[]);
  assert.equal(item.assistance,'independent');assert.deepEqual(item.independentEvidence.answer,[1]);
  const o=Object.values(saved.history.groups)[0].objectives['compute:containers.restart-policy'];
  assert.equal(o.independentEarned,1);assert.equal(o.assistedPresentations,0);
});

test('invalid feedback does not contaminate independent evidence',async()=>{
  const {service,store}=setup(),session=await start(service);
  await assert.rejects(feedback(service,session,[9]),/invalid choice/i);
  assert.equal(store.db.attempts[session.id].firstIndependentAnswers,undefined);
  const saved=await finish(service,session);assert.equal(saved.record.items[0].assistance,'independent');
});

test('historical records without assistance metadata remain unknown and unchanged',async()=>{
  const {service}=setup(),session=await start(service),saved=await finish(service,session);
  const historic=structuredClone(saved.record);delete historic.assistedQuestionIds;
  delete historic.items[0].assistance;delete historic.items[0].independentEvidence;
  const before=structuredClone(historic),history=statistics([historic]);
  const o=Object.values(history.groups)[0].objectives['compute:containers.restart-policy'];
  assert.equal(history.eligibleCount,1);assert.equal(o.earned,1);assert.equal(o.independentAvailable,0);
  assert.equal(o.unknownAssistancePresentations,1);assert.deepEqual(historic,before);
});
