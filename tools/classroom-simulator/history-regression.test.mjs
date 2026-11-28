import test from 'node:test';
import assert from 'node:assert/strict';
import {statistics} from './attempt-core.mjs';
const old={id:'isolated-history',status:'completed',source:'Server-graded explicit complete submission',rubricVersion:'component-rubric-previous',mode:'all',feedback:'exam',bankVersion:'archived-bank',earned:1,available:2,score:500,items:[{id:'q',familyId:'family',earned:1,available:2,components:[{domain:'storage',skill:'fixture',earned:1,available:2}]}]};
test('prior rubric completion remains interpretable without rescoring or duplication',()=>{
 const before=structuredClone(old),result=statistics([old,structuredClone(old)]);
 assert.equal(result.eligibleCount,1);assert.equal(result.duplicateRecordCount,1);
 assert.ok(result.groups['all|exam|archived-bank|component-rubric-previous']);assert.deepEqual(old,before);
});
test('test, invalid, timeout and explicitly ineligible records cannot enter completion averages',()=>{
 for(const patch of [{validity:'test'},{validity:'invalid'},{status:'timed-out'},{status:'abandoned'},{eligible:false},{available:0}])assert.equal(statistics([{...old,...patch}]).eligibleCount,0);
});
