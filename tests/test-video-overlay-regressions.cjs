const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const client = fs.readFileSync(path.join(__dirname, '../defaults/steamcord_client.js'), 'utf8');
function helper(name, end, context = {}) {
  const start = client.indexOf(`        window.${name} =`);
  assert.ok(start >= 0);
  context.window ||= {};
  vm.runInNewContext(client.slice(start, client.indexOf(end, start)), context);
  return context.window[name];
}

test('local relay retains resolution and raises bitrate for screen and camera separately', async () => {
  const configure = helper('__sc_configureRelaySender', '\n        window.STEAMCORD_startVideoRelay');
  for (const [kind, bitrate] of [['screen', 18000000], ['camera', 6000000]]) {
    let result;
    const params = {transactionId: 'keep', encodings: [{rid: 'a', active: true}, {rid: 'b', active: false}]};
    assert.equal(await configure({getParameters: () => params, setParameters: async p => result = p}, kind), true);
    assert.equal(result.degradationPreference, 'maintain-resolution');
    assert.equal(result.transactionId, 'keep');
    assert.equal(result.encodings[1].active, false);
    for (const enc of result.encodings) { assert.equal(enc.maxBitrate, bitrate); assert.equal(enc.scaleResolutionDownBy, 1); }
  }
});
test('older media engines and rejected sender parameters remain usable', async () => {
  const configure = helper('__sc_configureRelaySender', '\n        window.STEAMCORD_startVideoRelay');
  assert.equal(await configure({}, 'screen'), false);
  assert.equal(await configure({getParameters: () => ({encodings: []})}, 'screen'), false);
  assert.equal(await configure({getParameters: () => ({encodings: [{}]}), setParameters: async () => {throw Error('unsupported');}}, 'screen'), false);
});
test('video diagnostics never return participant/device IDs, SDP or network addresses', async () => {
  const pc = {connectionState: 'connected', getStats: async () => new Map([
    ['out', {type:'outbound-rtp', kind:'video', frameWidth:1920, frameHeight:1080, framesPerSecond:60, bytesSent:123, qualityLimitationReason:'cpu', remoteId:'secret'}],
    ['ip', {type:'local-candidate', address:'secret-ip'}],
  ])};
  const diagnostics = helper('__sc_videoDiagnostics', '\n        // A second encode', {
    window: {STEAMCORD_SHARE_STREAM: {getVideoTracks: () => [{getSettings: () => ({width:1280, height:720, deviceId:'secret-device'})}]},
      STEAMCORD_VIDEO: {'secret-user': {pc}}, __sc_videoTracksFor: () => [{kind:'screen', t:{getSettings: () => ({width:1920, height:1080, groupId:'secret-group'})}}]},
    setTimeout, clearTimeout,
  });
  const report = await diagnostics();
  assert.equal(report.capture[0].width, 1280);
  assert.equal(report.relays[0].stats[0].frameWidth, 1920);
  assert.ok(!JSON.stringify(report).includes('secret'));
});

test('relay diagnostics expose measured encoder cost, not just advertised capabilities', async () => {
  const pc = {connectionState:'connected', getStats:async()=>new Map([
    ['out', {type:'outbound-rtp',kind:'video',framesEncoded:300,totalEncodeTime:4.5,
      totalPacketSendDelay:0.2,powerEfficientEncoder:false,framesPerSecond:Infinity,
      encoderImplementation:'private implementation',remoteId:'secret'}],
  ])};
  const diagnose = helper('__sc_videoDiagnostics', '\n        // A second encode', {
    window:{STEAMCORD_VIDEO:{user:{pc}}},setTimeout,clearTimeout,
  });
  const stats=(await diagnose()).relays[0].stats[0];
  assert.equal(stats.totalEncodeTime,4.5);
  assert.equal(stats.totalPacketSendDelay,0.2);
  assert.equal(stats.powerEfficientEncoder,false);
  assert.equal(stats.framesPerSecond,undefined);
  assert.equal(stats.encoderImplementation,undefined);
  assert.equal(stats.remoteId,undefined);
});

test('WebKit overlay renders centered roster, self badges and escaped names', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../defaults/game_overlay/voice.html'), 'utf8');
  const roster = {style:{setProperty(){}},className:'',innerHTML:''};
  const pov = {style:{setProperty(){}},className:'',innerHTML:''};
  const data = {voice:{enabled:true, settings:{pos:'center-right',opacity:60}, users:[{username:'<self>',is_deafened:true,is_live:true}],events:[]},pov:{enabled:false}};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    window:{OVERLAY_CFG:{stateUrl:'fixture'}}, document:{getElementById: id => id==='roster'?roster:pov},
    fetch:async()=>({ok:true,text:async()=>JSON.stringify(data)}),setInterval(){},setTimeout(){}, console,
  });
  for(let i=0;i<8;i++) await Promise.resolve();
  assert.equal(roster.className, 'on center-right');
  assert.equal(roster.style.opacity, '0.6');
  assert.ok(roster.innerHTML.includes('&lt;self&gt;'));
  assert.equal((roster.innerHTML.match(/<svg /g)||[]).length,2);
});

test('WebKit overlay accepts the top and bottom center positions (#103)', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../defaults/game_overlay/voice.html'), 'utf8');
  for (const pos of ['top-center', 'bottom-center', 'nowhere']) {
    const roster = {style:{setProperty(){}},className:'',innerHTML:''};
    const pov = {style:{setProperty(){}},className:'',innerHTML:''};
    const data = {voice:{enabled:true, settings:{pos}, users:[{username:'a'}],events:[]},pov:{enabled:false}};
    vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
      window:{OVERLAY_CFG:{stateUrl:'fixture'}}, document:{getElementById: id => id==='roster'?roster:pov},
      fetch:async()=>({ok:true,text:async()=>JSON.stringify(data)}),setInterval(){},setTimeout(){}, console,
    });
    for(let i=0;i<8;i++) await Promise.resolve();
    assert.equal(roster.className, 'on ' + (pos === 'nowhere' ? 'bottom-left' : pos));
  }
  assert.match(html, /#roster\.top-center\s*\{[^}]*left: 50%/);
  assert.match(html, /#roster\.bottom-center\s*\{[^}]*left: 50%/);
});

test('WebKit overlay shows an eye next to viewers of my stream (#92)', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../defaults/game_overlay/voice.html'), 'utf8');
  const roster = {style:{setProperty(){}},className:'',innerHTML:''};
  const pov = {style:{setProperty(){}},className:'',innerHTML:''};
  const data = {voice:{enabled:true, settings:{}, users:[{username:'a', is_watching_me:true},{username:'b'}],events:[]},pov:{enabled:false}};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    window:{OVERLAY_CFG:{stateUrl:'fixture'}}, document:{getElementById: id => id==='roster'?roster:pov},
    fetch:async()=>({ok:true,text:async()=>JSON.stringify(data)}),setInterval(){},setTimeout(){}, console,
  });
  for(let i=0;i<8;i++) await Promise.resolve();
  const [a, b] = roster.innerHTML.split('<div class="row');
  assert.equal((roster.innerHTML.match(/stroke="#5a66f2"/g)||[]).length, 1);
  assert.ok(roster.innerHTML.indexOf('#5a66f2') < roster.innerHTML.indexOf('>b<'));
});

test('encoder diagnostics expose capabilities and settings without native account data',async()=>{
 const diagnose=helper('__sc_encoderDiagnostics','\n        window.__sc_videoDiagnostics',{
  window:{VesktopNative:{settings:{get:()=>({hardwareVideoEncoding:false,token:'secret-token'})}},navigator:{mediaCapabilities:{encodingInfo:async()=>({supported:true,smooth:true,powerEfficient:false,deviceId:'secret-device'})}}},setTimeout,clearTimeout
 });
 const r=await diagnose();assert.equal(r.hardwareRequested,false);assert.equal(r.capabilities.length,4);assert.equal(r.capabilities.every(c=>c.supported&&!c.powerEfficient),true);assert.equal(JSON.stringify(r).includes('secret'),false);
});
test('older runtimes with no native encoder setting still provide a diagnostic report',async()=>{
 const diagnose=helper('__sc_encoderDiagnostics','\n        window.__sc_videoDiagnostics',{window:{},setTimeout,clearTimeout});const r=await diagnose();assert.equal(r.hardwareRequested,null);assert.equal(r.capabilities.length,0);
});
