import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,basename,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SQLiteClassroomStore} from './classroom-store.mjs';
import {ClassroomService} from './classroom-service.mjs';
import {checkpointBank} from './checkpoint-bank.mjs';
import {classroomAuth,handleSession} from './classroom-auth.mjs';
import {createClassroomHandler} from './classroom-api.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const modulePath=process.env.PLAYWRIGHT_MODULE_PATH;
if(!modulePath)throw new Error('Use an existing Playwright installation through PLAYWRIGHT_MODULE_PATH; this check installs nothing.');
const {chromium}=createRequire(modulePath)(modulePath);
const dir=await mkdtemp(join(tmpdir(),'classroom-browser-'));
const output=resolve(process.argv[2]||join(dir,'screenshots'));await mkdir(output,{recursive:true});
const store=new SQLiteClassroomStore(join(dir,'synthetic.db'));
const secret='synthetic-browser-check-secret-for-isolated-tests';
const learnerCode='synthetic-browser-learner-code-only';
const reviewerCode='synthetic-browser-reviewer-code-only';
const origin='http://classroom.test';
const service=new ClassroomService({store,secret,bank:id=>checkpointBank(id,{pick:()=>0})});
const auth=classroomAuth({secret,learnerCode,reviewerCode,secure:false});
const handler=createClassroomHandler({service,authenticate:req=>auth.authenticate(req),origin});
const errors=[];
let browser;
async function context(options={}){
  const ctx=await browser.newContext(options);
  await ctx.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith('/api/')){
      const headers=await request.allHeaders();const req={method:request.method(),headers,body:request.postData()||'{}',socket:{remoteAddress:'synthetic-browser'}};
      const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(v){this.data=v;return this;}};
      try {
        if(url.pathname==='/api/session')await handleSession({req,res,auth,origin,store});
        else await handler(req,res);
        await route.fulfill({status:res.statusCode||200,headers:{'Content-Type':'application/json',...res.headers},body:JSON.stringify(res.data)});
      }catch(error){errors.push(error.message);await route.fulfill({status:500,body:'{}'});}
      return;
    }
    const files={'/progress':'public/progress.html','/progress.html':'public/progress.html','/progress.js':'public/progress.js','/progress.css':'public/progress.css'};
    const file=files[url.pathname];if(!file)return route.fulfill({status:404,body:'Not found'});
    await route.fulfill({status:200,contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html',body:await readFile(join(root,file))});
  });
  return ctx;
}
async function login(page,code){
  await page.goto(origin+'/progress');await page.locator('#accessCode').fill(code);await page.getByRole('button',{name:/Continue to my classroom/}).click();await page.locator('#dashboard').waitFor({state:'visible'});
}
try{
  browser=await chromium.launch({headless:true,...(process.env.CLASSROOM_BROWSER_PATH?{executablePath:process.env.CLASSROOM_BROWSER_PATH}:{}),args:['--disable-gpu']});
  const ctx=await context({viewport:{width:1440,height:1050}});
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',dialog=>dialog.accept());
  await login(page,learnerCode);assert.equal(await page.locator('#verifiedCount').textContent(),'0 of 2');
  await page.screenshot({path:join(output,'classroom-desktop.png'),fullPage:true});
  const card=page.locator('.checkpoint-card').filter({hasText:'Azure — Storage access and private networking'});
  await card.getByRole('button',{name:'Start knowledge check'}).click();
  const bank=checkpointBank('azure-storage-access',{pick:()=>0});
  for(let i=0;i<bank.questions.length;i++){
    const q=bank.questions[i];await page.locator('input[name="'+q.id+'"][value="'+q.correct[0]+'"]').check();
    if(i<bank.questions.length-1)await page.getByRole('button',{name:'Next',exact:true}).click();
  }
  await page.getByRole('button',{name:'Submit checkpoint',exact:true}).click();
  await page.locator('#dashboard').waitFor({state:'visible'});
  assert.ok((await page.locator('#notice').textContent()).includes('Saved: 1000/1,000'));
  assert.equal(await page.locator('#verifiedCount').textContent(),'0 of 2');
  await card.getByRole('button',{name:'Prepare practical evidence'}).click();
  await page.locator('#outputJson').fill(JSON.stringify({layer:'authorization',role:'Storage Blob Data Reader',scope:'container',changedLayer:'dns-network'}));
  await page.locator('#artifactUrl').fill('https://github.com/example/synthetic-evidence/commit/1234567');
  const notes='Synthetic browser QA only. The changed case was independently diagnosed, permission and network evidence were separated, and required checks were explained.';
  await page.locator('#explanation').fill(notes);await page.locator('#changedAnswer').fill(notes);
  await page.getByRole('button',{name:'Save evidence for review'}).click();await page.locator('#dashboard').waitFor({state:'visible'});
  assert.equal(await page.locator('#verifiedCount').textContent(),'0 of 2');
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await login(page,reviewerCode);await page.locator('.review-card').waitFor();
  for(const checkbox of await page.locator('.review-card input[type=checkbox]').all())await checkbox.check();
  for(const select of await page.locator('.review-card select').all())await select.selectOption('2');
  await page.locator('.review-card textarea').fill(notes);
  await page.getByRole('button',{name:'Record practical review'}).click();
  await page.waitForFunction(()=>document.getElementById('verifiedCount').textContent==='1 of 2');
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await login(page,learnerCode);assert.equal(await page.locator('#verifiedCount').textContent(),'1 of 2');
  const module=page.locator('.checkpoint-card').filter({hasText:'Module 1 — Operations Inventory and Reporting'});
  await module.getByRole('button',{name:'Start knowledge check'}).click();
  await page.locator('input[type=radio]').first().check();
  await page.getByRole('button',{name:'Next',exact:true}).click();await page.waitForTimeout(600);
  const second=await context({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1});
  const mobile=await second.newPage();mobile.on('pageerror',e=>errors.push(e.message));mobile.on('dialog',dialog=>dialog.accept());
  await login(mobile,learnerCode);await mobile.locator('.checkpoint-card').filter({hasText:'Module 1 — Operations Inventory and Reporting'}).getByRole('button',{name:'Start knowledge check'}).click();
  assert.ok((await mobile.locator('#questionCount').textContent()).startsWith('Question 2'));
  await mobile.getByRole('button',{name:'Save and return to progress'}).click();
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await mobile.screenshot({path:join(output,'classroom-mobile.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,checks:['real browser login','knowledge completion saves without verification','practical output waits for mentor','reviewer verification','second-client server draft recovery','mobile no horizontal overflow'],screenshots:output,transport:'Browser requests routed directly to the real API handler and SQLite. Live loopback/hosted networking not exercised.'}));
}finally{
  if(browser)await browser.close();await store.close();
  const target=resolve(dir);if(!target.startsWith(resolve(tmpdir())+sep)||!basename(target).startsWith('classroom-browser-'))throw new Error('Unsafe browser fixture cleanup');
  await rm(target,{recursive:true,force:true});
}
