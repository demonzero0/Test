import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {patchLegacyHtml} from './patch-legacy-frontend.mjs';
const original="function requestSubmit(){const incomplete=questions.filter((_,j)=>!answered(j)).length;$('submitMessage').textContent='Submit now?';$('submitPrompt').hidden=false} function finish(auto=false){if(submitted)return;auto=auto||Date.now()>=end;submitted=true;syncScore()}";
function setup(complete){const elements={submitMessage:{},submitPrompt:{hidden:false},notice:{}};let saves=0,reviews=0;const context=vm.createContext({questions:[1,2],answered:()=>complete,$:id=>elements[id],review:()=>reviews++,Date,syncScore:()=>saves++});vm.runInContext('let submitted=false,end=Date.now()+10000;'+patchLegacyHtml(original),context);return {context,elements,saves:()=>saves,reviews:()=>reviews}}
test('legacy UI request blocks incomplete tests and directs to review',()=>{const x=setup(false);vm.runInContext('requestSubmit()',x.context);assert.equal(x.elements.submitPrompt.hidden,true);assert.match(x.elements.notice.textContent,/incomplete/);assert.equal(x.reviews(),1);assert.equal(x.saves(),0)});
test('legacy UI final guard blocks direct incomplete submission',()=>{const x=setup(false);vm.runInContext('finish()',x.context);assert.equal(x.saves(),0)});
test('legacy UI complete explicit submission still runs once',()=>{const x=setup(true);vm.runInContext('requestSubmit();finish();finish()',x.context);assert.equal(x.elements.submitPrompt.hidden,false);assert.equal(x.saves(),1)});
test('unknown or already patched frontend is rejected rather than overwritten',()=>{assert.throws(()=>patchLegacyHtml('unknown revision'));assert.throws(()=>patchLegacyHtml(patchLegacyHtml(original)))});

import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {join,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
test('patch command writes a separate candidate and leaves baseline unchanged',async()=>{
 const dir=await mkdtemp(join(import.meta.dirname,'az104-patch-fixture-'));
 try{const input=join(dir,'original.html'),output=join(dir,'candidate.html');await writeFile(input,original);execFileSync(process.execPath,[join(import.meta.dirname,'patch-legacy-frontend.mjs'),input,output]);assert.equal(await readFile(input,'utf8'),original);assert.match(await readFile(output,'utf8'),/Complete every required component/)}
 finally{if(!dir.startsWith(import.meta.dirname+sep))throw new Error('Unsafe fixture cleanup');await rm(dir,{recursive:true,force:true})}
});
