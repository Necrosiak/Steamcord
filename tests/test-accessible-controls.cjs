const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(path,extra={}){
 const React={createElement:(type,props,...children)=>({type,props:props||{},children}),useState:()=>[false,()=>{}]};
 const api={exports:{},React,require:n=>n==='react'?React:n==='@decky/ui'?{DialogButton:extra.nativeFallback?null:'button'}:n.endsWith('/useSteamcordState')?{useSteamcordState:()=>extra.state}:n.endsWith('/qamUi')?{useQamUi:()=>({px:n=>n})}:n.endsWith('/i18n')?{t:k=>k}:n.endsWith('/Styled')?{focusHalo:()=>({}),toolbarBtnStyle:()=>({})}:extra[n]||{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,api);return api.exports;
}
for(const [file,key,state] of [['MuteButton','a11y_mute','is_muted'],['DeafenButton','a11y_deafen','is_deafened'],['DisconnectButton','a11y_disconnect',null]]){
 for(const value of [false,true]){
  const output=load(`src/components/buttons/${file}.tsx`,{state:{me:{[state]:value}}})[file]();
  assert.equal(output.props['aria-label'],key);
  if(state)assert.equal(output.props['aria-pressed'],value);
  const fallback=load(`src/components/buttons/${file}.tsx`,{state:{me:{[state]:value}},nativeFallback:true})[file]();
  assert.equal(fallback.type,'button');assert.equal(fallback.props['aria-label'],key);
  if(state)assert.equal(fallback.props['aria-pressed'],value);
  function icons(n){if(!n||typeof n!=='object')return;if(typeof n.type==='function')assert.equal(n.props['aria-hidden'],true);for(const c of n.children||[])icons(c);}
  icons(output);
 }
}
const styled=load('src/components/Styled.tsx',{'../qamUi':{useQamUi:()=>({px:n=>n})}});
for(const name of ['IconBtn','MiniBtn','InlineBtn','RowBtn']){
 const e=styled[name]({title:'Named control',active:true,on:true,pressed:true,children:'text'});
 assert.equal(e.props['aria-label'],'Named control',name);
 if(name!=='RowBtn')assert.equal(e.props['aria-pressed'],true,name);
}
const i18n=fs.readFileSync('src/i18n.ts','utf8');for(const key of ['a11y_mute','a11y_deafen','a11y_disconnect','a11y_refresh','a11y_fullscreen','a11y_screenshot','a11y_status_online','a11y_status_idle','a11y_status_dnd','a11y_status_invisible','a11y_change_status','a11y_add_reaction','a11y_cancel_reply'])assert.equal((i18n.match(new RegExp('    '+key+':','g'))||[]).length,9,key);
const index=fs.readFileSync('src/index.tsx','utf8');assert.match(index,/aria-label=\{t\("a11y_status_" \+ s.id\)\} aria-pressed=\{selected\}/);assert.match(index,/aria-expanded=\{open\}/);assert.match(index,/label=\{id === "config" \? t\("xv_settings"\) : undefined\}/);
const shared=fs.readFileSync('src/index.tsx','utf8');for(const button of ['MuteButton','DeafenButton','DisconnectButton'])assert.equal((shared.match(new RegExp('<'+button+' ?/>','g'))||[]).length,2,`QAM and expanded view share ${button}`);
console.log('Voice actions, toggle states, shared button labels and nine languages: OK');
