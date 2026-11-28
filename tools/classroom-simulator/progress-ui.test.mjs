import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,basename,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import {SQLiteClassroomStore} from './classroom-store.mjs';
import {ClassroomService} from './classroom-service.mjs';
import {checkpointBank} from './checkpoint-bank.mjs';
import {classroomAuth,handleSession} from './classroom-auth.mjs';
import {createClassroomHandler} from './classroom-api.mjs';
const script=await readFile(new URL('./public/progress.js',import.meta.url),'utf8');
const html=await readFile(new URL('./public/progress.html',import.meta.url),'utf8');
const origin='http://classroom.test';
const secret='isolated-ui-test-secret-at-least-32-characters',learnerCode='isolated-ui-learner-access-code',reviewerCode='isolated-ui-reviewer-access-code';
function dom(){
  const ids=new Map();
  class Element{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.handlers={};this.style={};this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.checked=false;this._text='';}
    set id(value){this._id=value;ids.set(value,this);}get id(){return this._id;}
    set textContent(value){this._text=String(value);this.children=[];}get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
    append(...children){this.children.push(...children);}
    appendChild(child){this.children.push(child);return child;}
    replaceChildren(...children){this._text='';this.children=[...children];}
    addEventListener(name,fn){(this.handlers[name]||=[]).push(fn);}
    async fire(name){for(const fn of this.handlers[name]||[])await fn({preventDefault(){},target:this});}
    async click(){if(!this.disabled)await this.fire(this.tagName==='FORM'?'submit':'click');}
    reset(){for(const element of ids.values())if(['INPUT','TEXTAREA'].includes(element.tagName))element.value='';}
  }
  const root=new Element('main');
  for(const match of html.matchAll(/<([a-z0-9]+)[^>]*\bid="([^"]+)"[^>]*>/gi)){
    const e=new Element(match[1]);e.id=match[2];e.hidden=/\bhidden\b/.test(match[0]);root.append(e);
  }
  const document={getElementById:id=>ids.get(id),createElement:tag=>new Element(tag)};
  return {document,ids,root};
}
const descendants=node=>[node,...node.children.flatMap(descendants)];
async function settle(predicate,message){
  for(let i=0;i<100;i++){if(predicate())return;await new Promise(setImmediate);}
  throw new Error('UI did not settle: '+message);
}
async function fixture(){
  const dir=await mkdtemp(join(tmpdir(),'classroom-ui-'));
  const store=new SQLiteClassroomStore(join(dir,'ui.db'));
  const service=new ClassroomService({store,secret,bank:id=>checkpointBank(id,{pick:()=>0})});
  const auth=classroomAuth({secret,learnerCode,reviewerCode,secure:false});
  const handler=createClassroomHandler({service,origin,authenticate:req=>auth.authenticate(req)});
  const d=dom();let cookie='',loseComplete=false,timerId=0;
  const timers=new Map();
  const fetcher=async(path,options)=>{
    const req={method:options.method,headers:{origin,cookie},body:options.body,socket:{remoteAddress:'synthetic-ui'}};
    const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;}};
    if(path==='/api/session')await handleSession({req,res,auth,origin,store});else await handler(req,res);
    if(res.headers['Set-Cookie'])cookie=res.headers['Set-Cookie'];
    if(loseComplete&&JSON.parse(options.body).action==='complete'){loseComplete=false;throw new Error('Synthetic response lost after server acceptance');}
    return {ok:res.statusCode===200,status:res.statusCode,json:async()=>structuredClone(res.body)};
  };
  const context=vm.createContext({document:d.document,window:{confirm:()=>true},fetch:fetcher,crypto:{randomUUID},Blob,URL,console,
    setTimeout(fn){const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),
    setInterval(){return ++timerId;},clearInterval(){},
  });
  vm.runInContext(script,context,{timeout:1000});
  await settle(()=>d.ids.get('notice').textContent.includes('Sign in'),'initial sign-in');
  const findButton=(label,scope=d.root)=>descendants(scope).find(e=>e.tagName==='BUTTON'&&e.textContent===label);
  async function login(code){d.ids.get('accessCode').value=code;await d.ids.get('loginForm').fire('submit');await settle(()=>!d.ids.get('dashboard').hidden,'dashboard');}
  async function start(){const b=findButton('Start knowledge check',d.ids.get('checkpointCards'));await b.click();await settle(()=>!d.ids.get('assessment').hidden,'assessment');}
  async function answerAll(){
    for(const q of checkpointBank('azure-storage-access',{pick:()=>0}).questions){
      const input=descendants(d.ids.get('question')).find(e=>e.tagName==='INPUT'&&e.name===q.id&&e.value===String(q.correct[0]));
      assert.ok(input,'The rendered option exists');await input.fire('change');
      const next=d.ids.get('nextQuestion');if(!next.disabled)await next.click();
    }
  }
  return {...d,service,store,login,start,answerAll,findButton,loseNextCompletion(){loseComplete=true;},async cleanup(){await store.close();const target=resolve(dir);if(!target.startsWith(resolve(tmpdir())+sep)||!basename(target).startsWith('classroom-ui-'))throw new Error('Unsafe UI fixture cleanup');await rm(target,{recursive:true,force:true});}};
}
test('actual progress UI drives the real API and store through knowledge, practical evidence and separate reviewer verification',async()=>{
  const h=await fixture();
  try{
    await h.login(learnerCode);assert.equal(h.ids.get('verifiedCount').textContent,'0 of 2');
    await h.start();await h.answerAll();await h.ids.get('submitAssessment').click();
    assert.equal(h.ids.get('verifiedCount').textContent,'0 of 2');assert.ok(h.ids.get('notice').textContent.includes('Saved: 1000/1,000'));
    await h.findButton('Prepare practical evidence',h.ids.get('checkpointCards')).click();
    h.ids.get('outputJson').value=JSON.stringify({layer:'authorization',role:'Storage Blob Data Reader',scope:'container',changedLayer:'dns-network'});
    h.ids.get('artifactUrl').value='https://github.com/example/synthetic-evidence/commit/1234567';
    const note='Synthetic UI evidence only: the independent explanation separates authorization from private DNS and validates the changed operation against the effective role scope.';
    h.ids.get('explanation').value=note;h.ids.get('changedAnswer').value=note;h.ids.get('practicalAssistance').value='independent';
    await h.ids.get('evidenceForm').fire('submit');assert.equal(h.ids.get('verifiedCount').textContent,'0 of 2');
    await h.ids.get('signOut').click();await h.login(reviewerCode);
    await settle(()=>descendants(h.ids.get('reviewQueue')).some(e=>e.tagName==='FORM'),'review form');
    const form=descendants(h.ids.get('reviewQueue')).find(e=>e.tagName==='FORM');
    for(const input of descendants(form).filter(e=>e.tagName==='INPUT'))input.checked=true;
    for(const select of descendants(form).filter(e=>e.tagName==='SELECT'))select.value='2';
    descendants(form).find(e=>e.tagName==='TEXTAREA').value=note;
    await form.fire('submit');await settle(()=>h.ids.get('verifiedCount').textContent==='1 of 2','review verification');assert.equal(h.ids.get('verifiedCount').textContent,'1 of 2');
    assert.equal((await h.service.progress('learner')).verified,1);
  }finally{await h.cleanup();}
});
test('actual progress UI recovers a lost completion response without re-editing or duplicating the accepted submission',async()=>{
  const h=await fixture();
  try{
    await h.login(learnerCode);await h.start();await h.answerAll();h.loseNextCompletion();
    await h.ids.get('submitAssessment').click();
    assert.ok(h.ids.get('notice').textContent.includes('Synthetic response lost'));
    await h.ids.get('submitAssessment').click();
    assert.ok(h.ids.get('notice').textContent.includes('Saved: 1000/1,000'));
    assert.equal((await h.service.export('learner')).records.length,1);
    assert.equal((await h.service.progress('learner')).verified,0);
  }finally{await h.cleanup();}
});
