const fs=require('fs'),vm=require('vm'),ts=require('typescript'),assert=require('node:assert/strict');
async function main(){
 let visible=false,tick,timerCount=0,now=1,fail=false,blocked,resolve;
 const calls=[];
 const context={exports:{},Date:{now:()=>now},setInterval:fn=>{tick=fn;timerCount++;return 1;},clearInterval:()=>timerCount--,require:name=>name==='./steamCompat'?{readSideMenuVisible:()=>visible}:{call:async(name,value)=>{calls.push([name,value]);if(fail)throw Error('offline');if(blocked)await new Promise(r=>resolve=r);return true;}}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/povMenuVisibility.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
 const api=context.exports,flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 api.startPovMenuVisibility();await flush();assert.deepEqual(calls.at(-1),['set_overlay_menu_visible',false]);
 api.startPovMenuVisibility();assert.equal(timerCount,1);
 visible=true;tick();await flush();assert.equal(calls.at(-1)[1],true);
 const count=calls.length;tick();await flush();assert.equal(calls.length,count,'no repeated writes for every poll');
 now+=10001;tick();await flush();assert.equal(calls.length,count+1,'renew active menu lease');
 visible=false;tick();await flush();assert.equal(calls.at(-1)[1],false);
 fail=true;visible=true;tick();await flush();const failed=calls.length;fail=false;tick();await flush();assert.equal(calls.length,failed+1,'retry after transient failure');
 visible=null;tick();await flush();assert.equal(calls.at(-1)[1],false,'unknown menu store cannot keep POV hidden');
 blocked=true;visible=true;tick();await flush();api.stopPovMenuVisibility();blocked=false;resolve();await flush();
 assert.equal(calls.at(-1)[1],false,'release queued after an in-flight hide');assert.equal(timerCount,0);
 const source=fs.readFileSync('src/index.tsx','utf8');assert.match(source,/startPovMenuVisibility\(\)/);assert.match(source,/stopPovMenuVisibility\(\)/);
 console.log('POV menu transitions, heartbeat, retries, unknown stores, serial unload and lifecycle: OK');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
