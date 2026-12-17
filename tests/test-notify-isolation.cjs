const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync('src/notify.ts', 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;
const values = new Map();
const listeners = new Map();
const calls = [];
const chat = [];
const ownHandle = { dismiss() {} };
const unrelatedHandle = { dismiss() {} };
const toaster = { toast(value) { calls.push(value); return value.title === 'Other plugin' ? unrelatedHandle : ownHandle; } };
const original = toaster.toast;
const unrelated = { notifications: [{ decky: true, data: { title: 'Other plugin' } }] };
const tray = [unrelated];
const exportsObject = {};
const context = {
  exports: exportsObject,
  require(name) {
    if (name === '@decky/api') return { toaster };
    if (name === '@decky/ui') return { findModuleExport() {}, Navigation: {} };
    if (name === './steamCompat') return require('./helpers/steam-compat.cjs')(context.window);
    if (name === './i18n') return { t: (key) => key };
    throw new Error(`Unexpected import: ${name}`);
  },
  localStorage: { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) },
  window: {
    DeckyPluginLoader: { toaster },
    SteamUIStore: { MainInstanceUIMode: 4 },
    NotificationStore: { m_rgNotificationTray: tray, RemoveGroupFromTray() { assert.fail('must not remove unrelated history'); } },
    SteamClient: { ClientNotifications: { DisplayClientNotification(type, json) { chat.push({ type, payload: JSON.parse(json) }); } } },
    addEventListener(name, fn) { listeners.set(name, fn); },
    dispatchEvent(event) { listeners.get(event.type)?.(); },
  },
  Event: class { constructor(type) { this.type = type; } },
  console,
};
vm.runInNewContext(js, context);
const api = exportsObject;
function checkIsolation() {
  assert.equal(toaster.toast, original);
  assert.equal(toaster.toast({ title: 'Other plugin' }), unrelatedHandle);
  assert.equal(tray.length, 1);
  assert.equal(tray[0], unrelated);
}
checkIsolation();
api.notify({ title: 'Steamcord', body: 'Default chat style', dm: true });
assert.equal(chat.length, 1);
assert.equal(chat[0].type, 2);
assert.equal(chat[0].payload.body, 'Default chat style');
api.setNativeToasts(true);
api.notify({ title: 'Steamcord', body: 'Native', onClick: ownHandle.dismiss });
assert.equal(calls.at(-1).body, 'Native');
assert.equal(calls.at(-1).onClick, ownHandle.dismiss);
checkIsolation();
api.setNativeToasts(false);
checkIsolation();
api.setNativeToasts(true);
context.window.SteamUIStore.MainInstanceUIMode = 7;
api.notify({ title: 'Steamcord', body: 'Desktop fallback' });
assert.equal(chat.at(-1).payload.body, 'Desktop fallback');
context.window.SteamUIStore.MainInstanceUIMode = 4;
api.setStreamerMode('always');
const count = calls.length;
api.notify({ title: 'Steamcord', body: 'Held while streaming' });
assert.equal(calls.length, count);
// #144 : un avis sur le partage en cours passe tout de suite, dans les deux rendus.
api.notify({ title: 'Steamcord', body: 'About the share', urgent: true });
assert.equal(calls.at(-1).body, 'About the share');
api.setNativeToasts(false);
api.notify({ title: 'Steamcord', body: 'About the share, chat style', urgent: true });
assert.equal(chat.at(-1).payload.body, 'About the share, chat style');
api.setNativeToasts(true);
checkIsolation();
api.setStreamerMode('off');
assert.equal(calls.at(-1).body, 'Held while streaming');
checkIsolation();
// The initializer must not reinstall the removed override.
assert.doesNotMatch(fs.readFileSync('src/index.tsx', 'utf8'), /patchDeckyToaster/);
assert.doesNotMatch(source, /DeckyPluginLoader|RemoveGroupFromTray|m_rgNotificationTray/);
const backend = fs.readFileSync('main.py', 'utf8');
const screenshot = backend.slice(backend.indexOf('async def post_screenshot'), backend.indexOf('async def get_screen_bounds'));
assert.match(screenshot, /await cls\._toast\("Steamcord", "Error while posting screenshot"\)/);
assert.match(fs.readFileSync('src/index.tsx', 'utf8'), /urgent: payload\.urgent/);
console.log('Steamcord routing preserves the shared toaster, unrelated handles and history');

// Steamcord must not dismantle Decky's renderer wrapper or prevent React patches.
const entry = fs.readFileSync('src/index.tsx', 'utf8');
assert.doesNotMatch(entry, /delete\s+\w+\.prototype\.(?:render|isReactComponent|updater)/);
assert.doesNotMatch(entry, /Object\.defineProperty\([^;]*(?:createElement|['"]jsx['"]|['"]jsxs['"])/);
console.log("Steamcord leaves Decky's React renderer instrumentation intact");

// An old module must not replay its held notifications after unloading.
api.setStreamerMode('always');
api.notify({title:'held before unload',body:'private'});
const beforeDispose=chat.length+calls.length;
api.disposeNotifications();
api.setStreamerMode('off');
api.notify({title:'late callback',body:'ignored'});
assert.equal(chat.length+calls.length,beforeDispose);
checkIsolation();
console.log('Unloaded notification module does not replay held or late callbacks');
