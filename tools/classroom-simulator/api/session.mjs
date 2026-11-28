import {createClassroomRuntime,environmentConfig} from '../classroom-runtime.mjs';
import {handleSession} from '../classroom-auth.mjs';
let runtime;
export default async function handler(req,res){
  try{
    runtime||=createClassroomRuntime(environmentConfig());
    return await handleSession({req,res,auth:runtime.auth,origin:runtime.origin,store:runtime.store});
  }catch{
    res.setHeader('Cache-Control','private, no-store');
    return res.status(503).json({error:'The classroom pilot is awaiting its approved hosting connection.'});
  }
}
