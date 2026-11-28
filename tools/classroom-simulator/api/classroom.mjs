import {createClassroomRuntime,environmentConfig} from '../classroom-runtime.mjs';
let runtime;
export default async function handler(req,res){
  try{
    runtime||=createClassroomRuntime(environmentConfig());
    return await runtime.handler(req,res);
  }catch{
    res.setHeader('Cache-Control','private, no-store');
    return res.status(503).json({error:'The classroom pilot needs its approved shared storage and access settings. No progress is being recorded here yet.'});
  }
}
