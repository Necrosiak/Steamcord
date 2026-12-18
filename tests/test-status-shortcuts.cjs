const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('defaults/steamcord_client.js','utf8');
async function main() {
  const a=source.indexOf('case "$set_status":'), b=source.indexOf('case "$get_status":',a);
  const setStatus=new Function('getStatusProtoStore','data',`return (async()=>{let result; switch('$set_status'){${source.slice(a,b)}} return result;})()`);
  let value={status:{status:{value:'idle'},statusCreatedAtMs:{value:'1'},statusExpiresAtMs:'99',customStatus:{text:'keep'}}};
  const store={updateAsync:async(key,fn)=>fn(value[key]),getCurrentValue:()=>value};
  const result=await setStatus(()=>store,{status:'dnd'});
  assert.equal(result.status,'dnd');
  assert.equal(value.status.statusExpiresAtMs,'0');
  assert.ok(BigInt(value.status.statusCreatedAtMs.value)>1n,'new status supersedes previous sessions');
  assert.equal(value.status.customStatus.text,'keep');
  await assert.rejects(setStatus(()=>null,{status:'online'}),/unavailable/);
  await assert.rejects(setStatus(()=>store,{status:'offline'}),/Invalid/);
  await assert.rejects(setStatus(()=>({...store,updateAsync:async()=>{}}),{status:'online'}),/not applied/);
  const ui=fs.readFileSync('src/index.tsx','utf8');
  const apply=ui.slice(ui.indexOf('const applyDiscordStatus'),ui.indexOf('let _statusLastSteam'));
  assert.ok(apply.indexOf('await call')<apply.indexOf('currentDiscordStatus ='));

  const ts=require('typescript');
  const seen=[], notices=[];
  let response={};
  const uiContext={currentDiscordStatus:'idle',statusListeners:new Set([id=>seen.push(id)]),call:async()=>response,notify:n=>notices.push(n),t:key=>key,console:{error(){}}};
  vm.createContext(uiContext);
  vm.runInContext(ts.transpileModule(apply+';globalThis.apply=applyDiscordStatus;',{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText,uiContext);
  await uiContext.apply('online');
  assert.equal(uiContext.currentDiscordStatus,'idle');assert.equal(seen.length,0);assert.equal(notices.length,1);
  response={status:'online'};await uiContext.apply('online');
  assert.equal(uiContext.currentDiscordStatus,'online');assert.deepEqual(seen,['online']);

  // #145 : la synchro automatique échoue en silence, puis réessaie.
  const sync=ui.slice(ui.indexOf('let _statusLastSteam'),ui.indexOf('const startStatusSync'));
  let now=1000,auto=true,persona=3,calls=0,fail=true;const toasts=[];
  const sc={currentDiscordStatus:'online',statusListeners:new Set(),notify:n=>toasts.push(n),t:k=>k,
    console:{error(){},warn(){},log(){}},Date:{now:()=>now},getAutoSync:()=>auto,readSteamPersona:()=>persona,
    steamToDiscord:s=>s===1?'online':'idle',call:async(_,id)=>{calls++;if(fail)throw new Error('discord_reconnecting');return {status:id};}};
  vm.createContext(sc);
  vm.runInContext(ts.transpileModule(apply+sync+';globalThis.sync=syncSteamStatus;',{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText,sc);
  await sc.sync();assert.equal(calls,1);assert.equal(toasts.length,0,'automatic failure stays silent');
  await sc.sync();assert.equal(calls,1,'waits before retrying');
  now+=10001;await sc.sync();assert.equal(calls,2);
  now+=10001;await sc.sync();assert.equal(calls,2,'delay grows');
  auto=false;now+=600000;await sc.sync();assert.equal(calls,2,'manual status stops retries');
  auto=true;fail=false;await sc.sync();assert.equal(calls,3);assert.equal(sc.currentDiscordStatus,'idle');
  now+=600000;await sc.sync();assert.equal(calls,3,'confirmed status is not sent again');
  await sc.sync(true);assert.equal(calls,4,'turning the setting on applies at once');
  persona=1;await sc.sync();assert.equal(sc.currentDiscordStatus,'online');

  const db=new Map();let account='100';
  const channels={ '1':{id:'1',type:1,recipients:['200']},'2':{id:'2',type:0,name:'general',guild_id:'300'},'3':{id:'3',type:0,guild_id:'300',name:'private'},'4':{id:'4',type:2,guild_id:'300'}};
  const C={UserStore:{getCurrentUser:()=>({id:account}),getUser:id=>({id,globalName:'Friend'})},ChannelStore:{getChannel:id=>channels[id]},GuildStore:{getGuild:()=>({name:'Server'})}};
  const ctx={Vencord:{Webpack:{Common:C},Util:{localStorage:{getItem:key=>db.get(key),setItem:(key,v)=>db.set(key,v)}}},window:{__scCompat:{store:()=>({can:(_,ch)=>ch.id!=='3',getStatus:id=>id==='200'?'idle':undefined})}},localStorage:{getItem:key=>db.get(key),setItem:(key,v)=>db.set(key,v)}};
  const start=source.indexOf('// BEGIN CONVERSATION SHORTCUTS'),end=source.indexOf('// END CONVERSATION SHORTCUTS');
  vm.runInNewContext(source.slice(start,end),ctx);
  const run=(action,id,pinned,dmPins)=>ctx.conversationShortcuts(action,id,pinned,dmPins);
  assert.throws(()=>ctx.conversationShortcuts('list',null,null,['1'],'other-account'),/discord_reconnecting/);
  run('visit','1');run('visit','2');run('visit','1');
  assert.deepEqual(Array.from(run('list'),x=>x.id),['1','2'],'visit reorders without duplicating');
  run('pin','2',true);
  assert.deepEqual(Array.from(run('list'),x=>x.id),['2','1']);
  assert.equal(run('list')[0].guild,'Server');
  assert.equal(run('list')[1].name,'Friend');
  assert.equal(run('list')[1].status,'idle','#146: a DM carries the status of the person');
  assert.equal(run('list')[0].status,null,'a server channel has no status');
  channels['1'].recipients=['201'];assert.equal(run('list')[1].status,'offline');
  Object.assign(channels['1'],{type:3,recipients:['200']});assert.equal(run('list')[1].status,null,'a group has no status');
  Object.assign(channels['1'],{type:1});
  assert.throws(()=>run('visit','3'),/unavailable/);
  assert.throws(()=>run('visit','4'),/unavailable/);
  assert.throws(()=>run('visit','999'),/unavailable/);
  account='101';assert.equal(run('list').length,0,'accounts do not share history');account='100';
  delete channels['2'];assert.deepEqual(Array.from(run('list'),x=>x.id),['1'],'deleted/inaccessible channels disappear');
  assert.equal(run('list',null,null,['1'])[0].pinned,true,'existing DM pins appear without migration');
  db.set('steamcord-conversations-v1:100','broken');assert.equal(run('list').length,0);
  assert.ok(![...db.values()].some(v=>v.includes('message text')));
  console.log('Status acknowledgement, timestamps, failures; account-scoped conversation ordering, pins and access checks: OK');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
