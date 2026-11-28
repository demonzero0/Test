import {ClassroomService} from './classroom-service.mjs';
import {D1ClassroomStore,SQLiteClassroomStore} from './classroom-store.mjs';
import {NotionProgressProjector} from './progress-projection.mjs';
import {classroomAuth} from './classroom-auth.mjs';
import {createClassroomHandler} from './classroom-api.mjs';
export function createClassroomRuntime(config){
  if(!config.origin||!/^https?:\/\//.test(config.origin))throw new Error('Classroom origin is required');
  const origin=new URL(config.origin);
  const local=['127.0.0.1','localhost','[::1]'].includes(origin.hostname);
  if(origin.protocol!=='https:'&&!local)throw new Error('HTTPS is required for hosted classrooms');
  const hosted=!!config.hosted;
  if((hosted||!local)&&config.store!=='d1')throw new Error('A shared durable classroom store is required for hosting; local disk is refused');
  const store=config.store==='d1'?new D1ClassroomStore({accountId:config.accountId,databaseId:config.databaseId,token:config.storeToken,fetcher:config.storeFetcher}):new SQLiteClassroomStore(config.dataFile);
  const auth=classroomAuth({secret:config.secret,learnerCode:config.learnerCode,reviewerCode:config.reviewerCode,owner:config.owner||'learner',secure:origin.protocol==='https:'});
  const service=new ClassroomService({store,secret:config.secret});
  const projector=config.notionToken&&config.notionPageId?new NotionProgressProjector({token:config.notionToken,pageId:config.notionPageId}):null;
  return {store,auth,service,origin:origin.origin,handler:createClassroomHandler({service,authenticate:req=>auth.authenticate(req),origin:origin.origin,learnerOwner:config.owner||'learner',projector}),projector};
}
export function environmentConfig(env=process.env){
  return {origin:env.CLASSROOM_ORIGIN,hosted:!!env.VERCEL||env.NODE_ENV==='production',store:env.CLASSROOM_STORE||'sqlite',dataFile:env.CLASSROOM_DATA_FILE,
    secret:env.CLASSROOM_SESSION_SECRET,learnerCode:env.CLASSROOM_LEARNER_CODE,reviewerCode:env.CLASSROOM_REVIEWER_CODE,
    accountId:env.CLASSROOM_D1_ACCOUNT_ID,databaseId:env.CLASSROOM_D1_DATABASE_ID,storeToken:env.CLASSROOM_D1_TOKEN,
    notionToken:env.CLASSROOM_NOTION_TOKEN,notionPageId:env.CLASSROOM_NOTION_PAGE_ID,owner:env.CLASSROOM_LEARNER_ID||'learner'};
}
