import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {GraphRecordStore} from '../src/domain/graph-store';
import {DiagnosticStore,testLiveAgent} from '../src/domain/diagnostics';
import {OpenRouter} from '../src/adapters/openrouter';
const root=resolve('..'),key=process.env.BEME_TEST_OPENROUTER_KEY;
if(!key)throw new Error('Set the temporary test key in the process environment. Never write it to the repository.');
const folder=`${root}/work/live-agent-${Date.now()}`;mkdirSync(folder,{recursive:true});
const child=spawn('java',['-Xmx256m','-cp',`${root}/.cache/relate-desktop/*`,`${root}/tools/RelateTestServer.java`,`${folder}/graph`],{stdio:['pipe','pipe','pipe']});
const lines=createInterface({input:child.stdout});const pending:{resolve:(s:string)=>void;reject:(e:Error)=>void}[]=[];
lines.on('line',line=>{const item=pending.shift();const data=JSON.parse(line);if(data.error)item?.reject(new Error(data.error));else item?.resolve(data.result);});
child.on('exit',code=>pending.splice(0).forEach(p=>p.reject(new Error(`Test engine exited (${code})`))));child.stderr.on('data',()=>{});
const execute=(queries:{cypher:string;params:Record<string,unknown>}[],transaction=false):Promise<string>=>new Promise((resolve,reject)=>{pending.push({resolve,reject});child.stdin.write(JSON.stringify({queries,transaction})+'\n');});
const store=new GraphRecordStore({open:async()=>{},execute,clear:async()=>{throw new Error('Global clear is disabled in live checks.');}});
const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),600000);
const model=process.env.BEME_TEST_MODEL??'meta/muse-ember-1.1:free';
try{
 await store.open();
 const scoped=new DiagnosticStore(store,`diagnostic:live-${Date.now()}:`,ids=>store.removeDiagnostics(ids));
 const checks=await testLiveAgent(scoped,new OpenRouter(key,model),model,controller.signal,r=>process.stdout.write(JSON.stringify(r)+'\n'));
 const report={model,at:new Date().toISOString(),checks,passed:checks.filter(r=>r.passed).length,total:checks.length,temporaryRecordsRemaining:(await store.list({namespace:'diagnostic:',current:false,limit:1000})).length};
 writeFileSync(`${root}/work/live-agent-results.json`,JSON.stringify(report,null,2));
 process.stdout.write(`Live checks: ${report.passed}/${report.total}; temporary records remaining: ${report.temporaryRecordsRemaining}\n`);
 if(report.passed!==report.total)process.exitCode=1;
}catch(e){const report={model,at:new Date().toISOString(),error:e instanceof Error?e.message:'Live checks failed'};writeFileSync(`${root}/work/live-agent-results.json`,JSON.stringify(report,null,2));process.stdout.write(JSON.stringify(report)+'\n');process.exitCode=1;}
finally{clearTimeout(timer);child.stdin.end();lines.close();child.kill();}
