const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../defaults/steamcord_client.js'), 'utf8');
const block = source.slice(source.indexOf('// BEGIN STREAM VISIBILITY POLICY'), source.indexOf('// END STREAM VISIBILITY POLICY'));
function fixture() {
 const context = { window: {} }; vm.createContext(context); vm.runInContext(block, context);
 const relays = new Set(), povs = new Set(), subscriptions = [], calls = [];
 const clock = { t: 0 };
 const policy = context.window.__sc_createVideoVisibility({
  now: () => clock.t, retried: () => calls.push(['retried']),
  hasPov: uid => povs.has(uid), relayUsers: () => [...relays], subscriptions: () => subscriptions,
  start: uid => { relays.add(uid); calls.push(['start',uid]); },
  stop: uid => { relays.delete(uid); calls.push(['stop',uid]); }, close: key => calls.push(['close',key]),
 });
 return {clock,policy,relays,povs,subscriptions,calls};
}
test('desktop policy leaves manually watched streams alone',()=>{
 const f=fixture();f.relays.add('a');f.subscriptions.push({userId:'a',key:'stream:a',viewing:true});
 f.policy.update(false,[]);f.policy.enforce();assert.deepEqual(f.calls,[]);
});
test('hidden QAM stops the video subscription, without touching voice or volume',()=>{
 const f=fixture();f.relays.add('a');f.subscriptions.push({userId:'a',key:'stream:a',viewing:true});
 f.policy.update(true,[]);assert.deepEqual(f.calls,[['stop','a'],['close','stream:a']]);
 f.policy.enforce();assert.equal(f.calls.filter(c=>c[0]==='close').length,1);
});
test('reopening a visible watched surface resumes the suspended relay once',()=>{
 const f=fixture();f.relays.add('a');f.policy.update(true,[]);f.policy.update(true,['a']);f.policy.enforce();
 assert.deepEqual(f.calls,[['stop','a'],['start','a']]);assert.equal(f.policy.canWatch('a'),true);
});
test('fullscreen and expanded surfaces retain only their watched streams',()=>{
 const f=fixture();f.relays.add('a');f.relays.add('b');
 f.subscriptions.push({userId:'a',key:'stream:a',viewing:true},{userId:'b',key:'stream:b',viewing:true});
 f.policy.update(true,['b']);assert.deepEqual(f.calls,[['stop','a'],['close','stream:a']]);
});
test('native streams without a watched UI surface are closed too',()=>{
 const f=fixture();f.subscriptions.push({userId:'a',key:'stream:a',viewing:true},{userId:'b',key:'stream:b',viewing:false});
 f.policy.update(true,[]);assert.deepEqual(f.calls,[['close','stream:a']]);
});
test('a running in-game POV remains visible when QAM is closed',()=>{
 const f=fixture();f.povs.add('a');f.relays.add('a');f.subscriptions.push({userId:'a',key:'stream:a',viewing:true});
 f.policy.update(true,[]);assert.deepEqual(f.calls,[]);assert.equal(f.policy.canWatch('a'),true);
 f.povs.delete('a');f.policy.enforce();assert.deepEqual(f.calls,[['stop','a'],['close','stream:a']]);
});
test('stop watching removes suspended intent and cannot auto-resume later',()=>{
 const f=fixture();f.policy.update(true,[]);f.policy.defer('a');f.policy.forget('a');f.policy.update(true,['a']);assert.deepEqual(f.calls,[]);
});
test('a watch request arriving before visibility is resumed by its lease',()=>{
 const f=fixture();f.policy.update(true,[]);assert.equal(f.policy.canWatch('a'),false);f.policy.defer('a');
 f.policy.update(true,['a']);assert.deepEqual(f.calls,[['start','a']]);
});
test('a stream Discord reopens or keeps is closed again, less and less often (#143)',()=>{
 const f=fixture();f.subscriptions.push({userId:'a',key:'stream:a',viewing:true});f.policy.update(true,[]);
 const at=[];let seen=1;
 for(f.clock.t=0;f.clock.t<=120000;f.clock.t+=500){f.policy.enforce();const n=f.calls.filter(c=>c[0]==='close').length;if(n>seen){at.push(f.clock.t);seen=n;}}
 assert.deepEqual(at,[3000,9000,21000,45000,75000,105000]);
 assert.equal(f.calls.filter(c=>c[0]==='retried').length,1);
 f.subscriptions[0].viewing=false;f.policy.enforce();f.subscriptions[0].viewing=true;const n=f.calls.length;
 f.policy.enforce();assert.equal(f.calls.length,n+1);
});
test('watching a stream stops the retries',()=>{
 const f=fixture();f.subscriptions.push({userId:'a',key:'stream:a',viewing:true});f.policy.update(true,[]);
 f.policy.update(true,['a']);f.clock.t=60000;f.policy.enforce();
 assert.equal(f.calls.filter(c=>c[0]==='close').length,1);
});
function subscriptions({viewers=[],connections,me='me',owner='a'}) {
 const start=source.indexOf('            subscriptions: () => {'), end=source.indexOf('            retried: () => {',start);
 const stores={SelectedChannelStore:{getVoiceChannelId:()=>'c'},UserStore:{getCurrentUser:()=>me&&{id:me}},
  ApplicationStreamingStore:{getViewerIds:()=>viewers},MediaEngineStore:{getMediaEngine:()=>({connections})}};
 const window={__scCompat:{store:n=>stores[n]},__sc_streamsForChannel:()=>[{key:'k',s:{ownerId:owner}}]};
 const context={window,Vencord:{}};vm.createContext(context);
 return vm.runInContext('({'+source.slice(start,end)+'})',context).subscriptions()[0].viewing;
}
test('a received stream counts even when the viewer list misses us (#143)',()=>{
 const stream=[{context:'default'},{context:'stream',streamUserId:'a'}];
 assert.equal(subscriptions({connections:stream}),true);
 assert.equal(subscriptions({viewers:['me'],connections:[]}),true);
 assert.equal(subscriptions({connections:[{context:'default'}]}),false);
 assert.equal(subscriptions({connections:undefined}),false);
});
test('our own Go Live is never closed, even before the account is known',()=>{
 const own=[{context:'stream',streamUserId:'me'}];
 assert.equal(subscriptions({connections:own,owner:'me',viewers:['me']}),false);
 assert.equal(subscriptions({connections:own,owner:'me',me:null}),false);
});
