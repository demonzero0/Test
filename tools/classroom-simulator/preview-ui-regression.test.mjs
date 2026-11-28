import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Execute the real recovered page and overlay with controlled clocks and an
// isolated DOM/storage fixture. No network, real timer wait, or real ledger.
const html=await readFile(new URL('./public/index.html',import.meta.url),'utf8');
const legacy=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const upgrade=await readFile(new URL('./public/preview-upgrade.js',import.meta.url),'utf8');
function storageFixture(){
  const data=new Map();let failHistory=false;
  return {getItem:key=>data.get(key)||null,setItem:(key,value)=>{if(failHistory&&key==='az104-review-history-v3')throw Error('isolated quota failure');data.set(key,value)},failHistory:value=>failHistory=value};
}
function harness(storage=storageFixture(),clock={now:1000000}){
  let fetches=0,uuid=0;const ids=new Map();
  class Element{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.handlers=new Map();this.attributes={};this.value='';this.hidden=false;this.disabled=false;this.checked=false;this._html='';this.textContent=''}
    set id(value){this._id=value;ids.set(value,this)}get id(){return this._id}
    appendChild(child){this.children.push(child);child.parent=this;return child}
    prepend(child){this.children.unshift(child);child.parent=this}
    insertBefore(child,before){const index=this.children.indexOf(before);if(index<0)this.appendChild(child);else this.children.splice(index,0,child);child.parent=this}
    set innerHTML(value){this._html=value;this.children=[];
      for(const m of value.matchAll(/id="([^"]+)"/g)){const el=new Element('div');el.id=m[1];this.appendChild(el)}
      if(this.tagName==='SELECT'){for(const m of value.matchAll(/<option(?: value="([^"]*)")?[^>]*>([^<]*)<\/option>/g)){const el=new Element('option');el.value=m[1]??m[2];el.textContent=m[2];this.appendChild(el)}this.value=this.children[0]?.value||''}
    }
    get innerHTML(){return this._html}
    get options(){return this.children.filter(c=>c.tagName==='OPTION')}
    setAttribute(name,value){this.attributes[name]=value}
    getAttribute(name){return this.attributes[name]??null}
    addEventListener(name,fn){const list=this.handlers.get(name)||[];list.push(fn);this.handlers.set(name,list)}
    removeEventListener(name,fn){this.handlers.set(name,(this.handlers.get(name)||[]).filter(f=>f!==fn))}
    async fire(name){for(const fn of [...(this.handlers.get(name)||[])])await fn({target:this})}
    async click(){if(!this.disabled)await this.fire('click')}
    focus(){document.activeElement=this}
    querySelectorAll(selector){return descendants(this).filter(el=>el.tagName===selector.toUpperCase())}
  }
  const descendants=el=>el.children.flatMap(c=>[c,...descendants(c)]);
  const main=new Element('main'),head=new Element('head'),document=new Element('document');
  document.head=head;document.createElement=tag=>new Element(tag);document.createTextNode=text=>{const el=new Element('text');el.textContent=text;return el};document.getElementById=id=>ids.get(id)||null;
  document.querySelector=selector=>selector==='main'?main:selector==='label[for="access"]'?ids.get('accessLabel'):null;
  for(const m of html.split('<script>')[0].matchAll(/id="([^"]+)"/g)){const el=new Element(m[1]==='mode'?'select':'div');el.id=m[1];main.appendChild(el)}
  const accessLabel=new Element('label');accessLabel.id='accessLabel';
  const mode=ids.get('mode');mode.innerHTML='<option value="advanced">Scenario practice</option><option value="weak">Priorities</option><option value="all">Mixed</option>';
  const setup=ids.get('setup');for(let j=0;j<3;j++)setup.appendChild(new Element('p'));
  for(const id of ['start','mode','access'])setup.appendChild(ids.get(id));
  const windowHandlers=new Map();
  const context=vm.createContext({document,localStorage:storage,Date:class extends Date{static now(){return clock.now}},crypto:{randomUUID:()=>`isolated-ui-${++uuid}`},setInterval:()=>1,clearInterval:()=>{},fetch:()=>{fetches++;throw Error('Unexpected network call')},addEventListener:(name,fn)=>windowHandlers.set(name,fn),console,Blob:class {},URL:{createObjectURL:()=>'',revokeObjectURL:()=>{}}});
  vm.runInContext(legacy,context,{filename:'recovered-index-inline.js'});vm.runInContext(upgrade,context,{filename:'preview-upgrade.js'});
  return {storage,clock,ids,document,context,fetches:()=>fetches,query:expression=>vm.runInContext(expression,context),all:el=>descendants(el)};
}

test('real UI timeout after background clock jump saves once, excludes completion, and survives refresh',async()=>{
  const h=harness();h.ids.get('mode').value='all';h.ids.get('behavior').value='exam';await h.ids.get('start').click();
  assert.equal(h.query('questions.length'),56);const deadline=h.query('end');assert.equal(deadline-h.clock.now,100*60000);
  await h.ids.get('review').click();const dropdownIndex=h.query('questions.findIndex(x=>isDD(x.q))');await h.ids.get('nav').children[dropdownIndex].click();
  const select=h.all(h.ids.get('question')).find(el=>el.tagName==='SELECT');assert.ok(select,'dropdown item exposes selects');select.value=select.options[1].value;await select.fire('change');
  h.ids.get('flag').checked=true;await h.ids.get('flag').fire('change');await h.ids.get('review').click();await h.ids.get('nav').children[3].click();
  h.clock.now=deadline-1000;h.query('tick()');assert.equal(h.query('submitted'),false);
  h.clock.now=deadline+120000;await h.document.fire('visibilitychange');
  const history=JSON.parse(h.storage.getItem('az104-review-history-v3'));assert.equal(history.length,1);assert.equal(history[0].status,'timed-out');assert.equal(history[0].explicitSubmit,false);assert.equal(history[0].elapsedMs,100*60000);
  assert.equal(h.query('AZ104PreviewCore.summary(JSON.parse(localStorage.getItem(AZ104PreviewCore.HISTORY)),"exam","all").count'),0);
  h.query('tick();finish(true)');assert.equal(JSON.parse(h.storage.getItem('az104-review-history-v3')).length,1);
  const restored=harness(h.storage,h.clock);assert.equal(restored.query('submitted'),true);assert.match(restored.ids.get('results').innerHTML,/Timed out/);assert.equal(JSON.parse(h.storage.getItem('az104-review-history-v3')).length,1);assert.equal(h.fetches()+restored.fetches(),0);
});

test('real explicit-submit save failure preserves pending result across refresh and retry saves once',async()=>{
  const h=harness();h.ids.get('mode').value='weak';h.ids.get('behavior').value='study';await h.ids.get('start').click();
  await h.ids.get('submit').click();assert.match(h.ids.get('submitMessage').textContent,/12 unanswered/);
  h.storage.failHistory(true);await h.ids.get('confirmSubmit').click();assert.equal(h.storage.getItem('az104-review-history-v3'),null);
  const pending=JSON.parse(h.storage.getItem('az104-review-draft-v3'));assert.equal(pending.result.status,'submitted');assert.equal(pending.saved,false);assert.equal(pending.result.earned,0);
  const restored=harness(h.storage,h.clock);assert.match(restored.ids.get('results').innerHTML,/Pending browser save/);const id=pending.result.id;
  h.storage.failHistory(false);await restored.ids.get('retryLocalSave').click();
  assert.equal(JSON.parse(h.storage.getItem('az104-review-history-v3')).length,1);assert.equal(JSON.parse(h.storage.getItem('az104-review-history-v3'))[0].id,id);
  const again=harness(h.storage,h.clock);assert.match(again.ids.get('results').innerHTML,/Saved once/);assert.equal(JSON.parse(h.storage.getItem('az104-review-history-v3')).length,1);assert.equal(h.fetches()+restored.fetches()+again.fetches(),0);
});
