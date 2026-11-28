import test from 'node:test';
import assert from 'node:assert/strict';
import {AttemptClient} from './attempt-client.mjs';
function fixture(){
  const data=new Map();let now=1000;
  const storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  let fail=true,records=0;
  const session={id:'isolated-reconnect',token:'fixture-token',deadline:61000,questions:[{id:'q',type:'single',options:['a','b']}]};
  const transport=async b=>{
    if(b.action==='start')return session;
    if(b.action==='resume')return {...session,state:'in-progress'};
    if(b.action==='complete'){if(fail){fail=false;throw Error('offline')}return {receipt:'fixture-receipt',record:{id:session.id}}}
    if(b.action==='record'){records++;return {saved:true,id:session.id}}
  };
  return {storage,transport,now:()=>now,advance:n=>now+=n,count:()=>records};
}
test('reconnect after lost submission keeps answers locked and retries the same payload',async()=>{
  const f=fixture(),c=new AttemptClient(f);await c.start({mode:'all'});c.saveDraft({q:[0]});
  await assert.rejects(c.submit(),/offline/);
  const restored=new AttemptClient(f);await restored.resume();
  assert.equal(restored.current.state,'submitted');assert.throws(()=>restored.saveDraft({q:[1]}),/locked/);
  assert.deepEqual(restored.current.submission.answers,{q:[0]});
  await restored.retry();await restored.retry();assert.equal(f.count(),1);
});
test('deadline countdown follows absolute time including a background interval',async()=>{
  const f=fixture(),c=new AttemptClient(f);await c.start({mode:'all'});
  assert.equal(c.remainingMs(),60000);f.advance(45000);assert.equal(c.remainingMs(),15000);
  f.advance(60000);assert.equal(c.remainingMs(),0);
});
test('private recovery export preserves pending payload after a save failure',async()=>{
  const f=fixture(),c=new AttemptClient(f);await c.start({mode:'all'});c.saveDraft({q:[1]},{flags:['q'],position:0});
  await assert.rejects(c.submit());const backup=JSON.parse(c.exportRecovery());
  assert.equal(backup.format,'az104-private-recovery-v1');assert.equal(backup.attempt.id,'isolated-reconnect');
  assert.deepEqual(backup.attempt.submission.answers,{q:[1]});assert.deepEqual(backup.attempt.flags,['q']);
});
