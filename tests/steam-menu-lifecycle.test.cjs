const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(process.argv[2] || require('node:path').join(__dirname, '../src/steamMenu.tsx'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }}).outputText;
const patcherCtx={exports:{},console:{debug(){}}};
const patcherSource=fs.readFileSync(require.resolve('@decky/ui').replace(/index\.js$/, 'utils/patcher.js'),'utf8');
vm.runInNewContext(ts.transpileModule(patcherSource,{compilerOptions:{allowJs:true,module:ts.ModuleKind.CommonJS}}).outputText,patcherCtx);
function setup(ready = true, gamepadFocus = false, layout = "legacy", saved = null) {
  const intervals = new Map(); let seq = 0;
  const item = () => null;
  const items = ['Home', 'Library', 'Store', 'Settings'].map(label => ({type:item, key:label, props:{label, route:'/'+label, onFocus(){}, icon:'old'}}));
  if (gamepadFocus) for (const item of items) { item.props.onGamepadFocus = item.props.onFocus; delete item.props.onFocus; }
  const inner = () => items;
  let element = {type:inner};
  const original = () => { if(layout === "fresh") element={type:inner}; return layout === "nested" ? ({props:{children:[null,{props:{children:element}}]}}) : ({props:{children:{props:{children:[element]}}}}); };
  const parent = {type:original, alternate:{type:original}};
  const node = {memoizedProps:{navID:'MainNavMenuContainer'},return:parent};
  let available = ready;
  const find = (value, pred, seen = new Set()) => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value); if(pred(value)) return value;
    for (const child of Object.values(value)) { const found = find(child,pred,seen); if(found) return found; }
  };
  const context = {window:{}, document:{getElementById:()=>available?{}:null},localStorage:{getItem:()=>saved}, console,
    setInterval:fn=>{intervals.set(++seq,fn);return seq},clearInterval:id=>intervals.delete(id),
    require:name=>name==='react'?{createElement:(type,p)=>({type, key:p.key,props:p})}:{afterPatch:patcherCtx.exports.afterPatch,findInReactTree:find,getReactRoot:()=>node}};
  vm.createContext(context);
  function load(code = compiled) {context.exports={};vm.runInContext("(function(){"+code+"})()",context);return context.exports.registerSteamMenu;}
  const render = () => { parent.type(); return element.type(); };
  const labels = () => Array.from(render(), x=>x.props.label);
  return {load,labels,render,items,parent,original,element,inner,intervals,getElement:()=>element,ready:()=>{available=true;for(const tick of intervals.values())tick()}};
}
function entry(id,order){return {id,label:id,route:'/'+id,icon:id,order}}
let checks=0;
function check(name, fn) {fn();checks++;console.log('PASS',name)}
check('three bundles share one patch and sort entries independently of load order',()=>{
 const s=setup();const a=s.load(),b=s.load(),c=s.load();
 const offB=b(entry('bonecast',30));const wrapper=s.parent.type;
 const offS=a(entry('steamcord',10));const offK=c(entry('skullkey',20));
 assert.equal(s.parent.type,wrapper);
 assert.deepEqual(s.labels(),['Home','Library','Store','steamcord','skullkey','bonecast','Settings']);
 assert.deepEqual(s.labels(),s.labels());
 offS();assert.deepEqual(s.labels(),['Home','Library','Store','skullkey','bonecast','Settings']);
 offB();assert.deepEqual(s.labels(),['Home','Library','Store','skullkey','Settings']);
 offK();assert.equal(s.parent.type,s.original);assert.equal(s.element.type,s.inner);
 assert.equal(s.intervals.size,0);
 assert.deepEqual(s.labels(),["Home","Library","Store","Settings"]);
});
check('old instance cleanup does not remove replacement',()=>{
 const s=setup();const register=s.load();const old=register(entry('skullkey',20));
 const replacement=register(entry('skullkey',20));old();
 assert.equal(s.labels().filter(x=>x==='skullkey').length,1);replacement();assert.equal(s.parent.type,s.original);
});
check('retry cancelled when last owner unloads before menu exists',()=>{
 const s=setup(false);const off=s.load()(entry('bonecast',30));assert.equal(s.intervals.size,1);off();assert.equal(s.intervals.size,0);s.ready();assert.equal(s.parent.type,s.original);
});
check('late menu and repeated unload/load do not accumulate wrappers',()=>{
 const s=setup(false);const register=s.load();let off=register(entry('bonecast',30));s.ready();
 assert.equal(s.labels().filter(x=>x==='bonecast').length,1);off();
 for(let i=0;i<5;i++){off=register(entry('bonecast',30));assert.equal(s.labels().filter(x=>x==='bonecast').length,1);off();}
 assert.equal(s.parent.type,s.original);
});
check('current Steam onGamepadFocus contract is supported',()=>{ const s=setup(true,true);const off=s.load()(entry('skullkey',20));assert.equal(s.labels().filter(x=>x==='skullkey').length,1);const added=s.render().find(x=>x.key==='necro-menu:skullkey');assert.equal(typeof added.props.onGamepadFocus,'function');off();});
check('updating the shared owner keeps sibling entries and replaces stale code',()=>{
 const s=setup();const old=s.load(compiled.replace('const REVISION = 3;', 'const REVISION = 1;'));
 const offOld=old(entry('steamcord',10));const before=s.parent.type;
 const offNew=s.load()(entry('bonecast',30));assert.notEqual(s.parent.type,before);
 assert.deepEqual(s.labels(),['Home','Library','Store','steamcord','bonecast','Settings']);
 offOld();assert.equal(s.labels().includes('bonecast'),true);offNew();assert.equal(s.parent.type,s.original);
});
check('legacy Steamcord entries are removed without touching unrelated menu items',()=>{
 const s=setup();
 for(let i=0;i<12;i++)s.items.splice(1,0,{type:()=>null,key:'steamcord',props:{label:'Discord',route:'/discord',onFocus(){}}});
 s.items.push({type:()=>null,key:'other-plugin',props:{label:'Other Discord plugin',route:'/other-discord',onFocus(){}}});
 const off=s.load()(entry('steamcord',10));
 assert.equal(s.labels().filter(x=>x==='Discord').length,0);
 assert.equal(s.labels().filter(x=>x==='steamcord').length,1);
 assert.equal(s.labels().filter(x=>x==='Other Discord plugin').length,1);
 off();
});
check('a changed menu wrapper shape still finds the component',()=>{
 const s=setup(true,false,'nested');const off=s.load()(entry('steamcord',10));
 assert.equal(s.labels().filter(x=>x==='steamcord').length,1);off();assert.equal(s.parent.type,s.original);
});
check('more than 64 fresh render elements do not exhaust the integration',()=>{
 const s=setup(true,false,'fresh');const off=s.load()(entry('steamcord',10));
 for(let i=0;i<200;i++)assert.equal(s.labels().filter(x=>x==='steamcord').length,1);
 off();assert.equal(s.parent.type,s.original);assert.equal(s.labels().includes('steamcord'),false);
});
check('old sibling bundles keep the new owner instead of reinstalling old patches',()=>{
 const legacySource=fs.readFileSync(require('node:path').join(__dirname,'fixtures/steam-menu-v3.tsx'),'utf8');
 const legacy=ts.transpileModule(legacySource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const s=setup();const old=s.load(legacy);const oldOff=old(entry('skullkey',20));
 const current=s.load();const off=current(entry('steamcord',10));const owner=s.parent.type;
 const boneOff=old(entry('bonecast',30));assert.equal(s.parent.type,owner);
 assert.deepEqual(s.labels(),['Home','Library','Store','steamcord','skullkey','bonecast','Settings']);
 oldOff();off();boneOff();assert.equal(s.parent.type,s.original);
});


check('fresh React elements retain stable component identity across redraws',()=>{
 const s=setup(true,false,'fresh');const off=s.load()(entry('steamcord',10));s.render();const first=s.getElement().type;
 for(let i=0;i<20;i++){s.render();assert.equal(s.getElement().type,first);}
 off();
});
check('fiber alternate copied by React does not retain or stack menu patches',()=>{
 const s=setup();let off=s.load()(entry('steamcord',10));const wrapped=s.parent.type;
 s.parent.alternate.type=wrapped;off();assert.equal(s.parent.alternate.type,s.original);
 for(let i=0;i<5;i++){off=s.load()(entry('steamcord',10));s.parent.alternate.type=s.parent.type;s.labels();off();assert.equal(s.parent.alternate.type,s.original);}
});

check('stale 1.48.2 wrappers copied into alternate fibers are removed on upgrade',()=>{
 const code=ts.transpileModule(fs.readFileSync(require('node:path').join(__dirname,'fixtures/steam-menu-1.48.2.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const s=setup();const oldOff=s.load(code)(entry('skullkey',20));
 // Simulate a React commit copying the live type over the alternate's patch.
 s.parent.alternate.type=s.parent.type;
 const off=s.load()(entry('steamcord',10));
 assert.equal(s.labels().filter(x=>x==='steamcord').length,1);
 oldOff();off();assert.equal(s.parent.type,s.original);assert.equal(s.parent.alternate.type,s.original);
});
check('foreign fiber wrappers survive menu disposal and stale render copies are inert',()=>{
 const s=setup(true,false,'fresh');const off=s.load()(entry('steamcord',10));s.render();const stale=s.getElement().type;
 let calls=0;const foreign=patcherCtx.exports.afterPatch(s.parent,'type',(_a,ret)=>{calls++;return ret;});const fn=s.parent.type;
 off();assert.equal(s.parent.type,fn);s.parent.type();assert.equal(calls,1);
 assert.equal(stale().some(x=>x.key==='necro-menu:steamcord'),false);
 foreign.unpatch();assert.equal(s.parent.type,s.original);
});
console.log(checks+' menu lifecycle checks passed');

check('friends route takes precedence over Store regardless of label',()=>{
 const s=setup();s.items.splice(3,0,{type:s.items[0].type,props:{label:'Amis et chat',route:'/friends',onFocus(){}}});
 const off=s.load()(entry('steamcord',10));assert.deepEqual(s.labels(),['Home','Library','Store','Amis et chat','steamcord','Settings']);off();
});
check('an explicit user position is preserved',()=>{
 const s=setup(true,false,'legacy','3');const off=s.load()(entry('steamcord',10));assert.deepEqual(s.labels(),['Home','Library','steamcord','Store','Settings']);off();
});

check('current Steam Friends action and steamweb route are recognized without labels',()=>{
 const s=setup();s.items[2].props.route='/steamweb';s.items.splice(3,0,{type:s.items[0].type,props:{label:'Freunde und Chat',onGamepadFocus(){},action(){SteamUIStore.SetQAMFriendsChatExpanded(true)}}});
 const off=s.load()(entry('steamcord',10));assert.deepEqual(s.labels(),['Home','Library','Store','Freunde und Chat','steamcord','Settings']);off();
});
check('current Steam Store route is a fallback when Friends action is absent',()=>{
 const s=setup();s.items[2].props.route='/steamweb';const off=s.load()(entry('bonecast',30));assert.deepEqual(s.labels(),['Home','Library','Store','bonecast','Settings']);off();
});
