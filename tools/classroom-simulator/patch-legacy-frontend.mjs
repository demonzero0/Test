// Apply only to a locally recovered copy of the inspected October 9 frontend.
// Refuses unknown versions and never edits the baseline or a deployment.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export function patchLegacyHtml(html){
  const changes=[
    ["function requestSubmit(){const incomplete=questions.filter((_,j)=>!answered(j)).length;", "function requestSubmit(){const incomplete=questions.filter((_,j)=>!answered(j)).length;if(incomplete){$('submitPrompt').hidden=true;$('notice').textContent='Answer all '+incomplete+' incomplete item(s) before submitting. No score was saved.';review();return;}"],
    ["function finish(auto=false){if(submitted)return;auto=auto||Date.now()>=end;submitted=true;", "function finish(auto=false){if(submitted)return;auto=auto||Date.now()>=end;if(!auto&&questions.some((_,j)=>!answered(j))){$('submitPrompt').hidden=true;$('notice').textContent='Complete every required component before submitting. No score was saved.';review();return;}submitted=true;"]
  ];
  let result=html;
  for(const [before,after] of changes){if(result.split(before).length!==2)throw new Error('Source revision does not match inspected frontend; no output written');result=result.replace(before,after)}
  return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [input,output]=process.argv.slice(2);if(!input||!output||resolve(input)===resolve(output))throw new Error('Provide separate baseline and candidate HTML paths');
  const text=patchLegacyHtml(await readFile(input,'utf8'));await mkdir(dirname(resolve(output)),{recursive:true});await writeFile(output,text,{encoding:'utf8',flag:'wx'});console.log('Local candidate written; production untouched');
}

