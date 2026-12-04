const fs=require('fs'),vm=require('vm'),ts=require('typescript'),assert=require('node:assert/strict');
async function main(){
 const slots=[],effects=[];let cursor=0,tick,muted=true,fail=false,readDeferred,setDeferred,reads=0,writes=0;
 const React={createElement:(type,props,...children)=>({type,props:props||{},children}),useState:init=>{const i=cursor++;if(!(i in slots))slots[i]=init;return [slots[i],v=>{slots[i]=v;}];},useRef:init=>{const i=cursor++;if(!(i in slots))slots[i]={current:init};return slots[i];},useEffect:(fn,deps)=>{const i=cursor++;if(!slots[i]||deps.some((v,j)=>v!==slots[i].deps[j])){slots[i]?.clean?.();effects.push(()=>{slots[i]={deps,clean:fn()};});}}};
 const calls={call:async(method,id,value)=>{if(method==='get_stream_mute'){reads++;if(readDeferred)return await readDeferred;return {muted};}writes++;if(fail)throw Error('refused');if(setDeferred)return await setDeferred;muted=value;return {muted};}};
 const context={exports:{},React,require:n=>n==='react'?React:n==='@decky/api'?calls:n==='../i18n'?{t:k=>k,errText:()=> 'error'}:n==='./Styled'?{InlineBtn:'button',Notice:'notice'}:{IcSpeaker:'speaker',IcSpeakerMuteFill:'muted'},setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{tick=null;}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/components/StreamMuteButton.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,context);
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 const render=(userId='123')=>{cursor=0;const e=context.exports.StreamMuteButton({userId});while(effects.length)effects.shift()();return e;};
 const button=tree=>tree.children.find(e=>e?.type==='button');
 assert.equal(button(render()).props.disabled,true);await flush();
 let tree=render();assert.equal(button(tree).props.on,true);assert.equal(writes,0,'mount preserves saved mute');
 let resolveRead;readDeferred=new Promise(r=>resolveRead=r);tick();await flush();
 let resolveSet;setDeferred=new Promise(r=>resolveSet=r);const oldClick=button(tree).props.onClick;
 const pending=oldClick();oldClick();await flush();assert.equal(writes,1,'same-render double activation cannot flip twice');
 resolveSet({muted:false});await pending;await flush();setDeferred=null;muted=false;
 resolveRead({muted:true});await flush();readDeferred=null;
 tree=render();assert.equal(button(tree).props.on,false,'late poll cannot overwrite confirmed unmute');
 muted=true;tick();await flush();tree=render();assert.equal(button(tree).props.on,true,'external stream mute is reflected');
 fail=true;await button(tree).props.onClick();tree=render();assert.equal(button(tree).props.on,true,'failed action retains mute');assert.ok(tree.children.some(e=>e?.type==='notice'));fail=false;
 tree=render('456');assert.equal(button(tree).props.disabled,true,'previous user state never appears for a new user');await flush();tree=render('456');assert.equal(button(tree).props.on,true);
 for(const slot of slots)slot?.clean?.();assert.equal(tick,null);
 console.log('Stream audio UI: saved mute, double-click, stale polling, external changes, failure, user change and cleanup: OK');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
