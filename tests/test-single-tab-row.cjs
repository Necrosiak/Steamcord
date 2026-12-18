// #146: one row of tabs, with text and voice together.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = (file, req = () => ({})) => {
  const ctx = { exports: {}, require: req, React: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText, ctx);
  return ctx.exports;
};
const plain = (v) => JSON.parse(JSON.stringify(v));

test('a server shows its text and voice channels together', () => {
  const { mergeGuilds } = load('src/guildMerge.ts');
  const out = plain(mergeGuilds(
    [{ id: 'a', channels: ['t1'], hidden: true }, { id: 'c', channels: ['t2'] }],
    [{ id: 'z', channels: ['v0'] }, { id: 'a', channels: ['v1'] }, { id: 'b', name: 'B', channels: ['v2'] }, { id: 'c', channels: [] }]));
  assert.deepEqual(out, [
    { id: 'z', channels: [], voice: ['v0'] },
    { id: 'a', channels: ['t1'], hidden: true, voice: ['v1'] },
    { id: 'b', name: 'B', channels: [], voice: ['v2'] },
    { id: 'c', channels: ['t2'], voice: [] }]);
  assert.deepEqual(plain(mergeGuilds([{ id: 'a', channels: [] }], [])), [{ id: 'a', channels: [], voice: [] }]);
});

test('the status dot: one person only, offline and invisible look the same', () => {
  const m = load('src/components/DmRow.tsx', (n) => n === '../i18n' ? { t: (k) => k } : n === './Styled' ? { ONLINE: '#0f0' } : {});
  const dm = (type, ...status) => ({ type, recipients: status.map((s) => ({ status: s })) });
  assert.equal(m.dmStatus(dm(1, 'idle')), 'idle');
  assert.equal(m.dmStatus(dm(1, undefined)), 'offline');
  assert.equal(m.dmStatus(dm(3, 'online')), undefined);
  assert.deepEqual(['online', 'streaming', 'idle', 'dnd', 'offline', 'invisible', 'unknown', undefined].map((s) => m.statusId(s)),
    ['online', 'invisible', 'idle', 'dnd', 'invisible', 'invisible', 'invisible', 'invisible']);
  assert.equal(m.statusLabel('offline'), 'status_offline');
  assert.deepEqual([['online', 'mobile'], ['idle', 'mobile'], ['dnd', 'streaming'], ['online', 'streaming'], ['offline', 'streaming'], ['online', null]].map(([s, b]) => m.statusId(s, b)),
    ['mobile', 'idle', 'streaming', 'streaming', 'invisible', 'online'], 'phone only when online, streaming whenever connected');
  assert.equal(m.statusLabel('online', 'mobile'), 'a11y_status_mobile');
  assert.deepEqual(['anna', '𝓐nna', '🎮 play', '', undefined].map(m.initial), ['A', '𝓐', '🎮', '', ''], 'an initial is never half a character');
});

test('every DM list draws the status dot (#146)', () => {
  for (const file of ['DmRow', 'DiscordExpanded', 'ConversationShortcuts', 'FriendsHub'])
    assert.match(fs.readFileSync(`src/components/${file}.tsx`, 'utf8'), /<WithStatus status=/, file);
});

test('every status has its own shape', () => {
  const { IcStatus } = load('src/components/Icons.tsx', (n) => n === 'react-icons/bs' ? new Proxy({}, { get: () => () => null }) : { useMemo: (f) => f() });
  const d = ['online', 'idle', 'dnd', 'invisible', 'streaming', 'mobile'].map((id) => IcStatus({ id }).props.children[0].props.d);
  assert.equal(new Set(d).size, 6);
});

test('the client reads streaming and phone from Discord', () => {
  const src = fs.readFileSync('defaults/steamcord_client.js', 'utf8');
  const i = src.indexOf('function presenceBadge'), body = src.slice(i, src.indexOf('} catch (_) { return null; }', i) + 28) + '}';
  const badge = (PS) => new Function('window', body + ';return presenceBadge("1")')({ __scCompat: { store: () => PS } });
  assert.equal(badge({ getActivities: () => [{ type: 0 }, { type: 1 }], isMobileOnline: () => true }), 'streaming');
  assert.equal(badge({ getActivities: () => [{ type: 0 }], isMobileOnline: () => true }), 'mobile');
  assert.equal(badge({ getActivities: () => [], isMobileOnline: () => false }), null);
  assert.equal(badge(undefined), null);
});

test('no command looks a store up without the fallback', () => {
  const src = fs.readFileSync('defaults/steamcord_client.js', 'utf8');
  const rest = src.slice(src.indexOf('// END DISCORD COMPATIBILITY REGISTRY'));
  assert.doesNotMatch(rest, /\b(Webpack|Wp|wp)\.findStore\(/);
});

test('new labels exist in all nine languages', () => {
  const i18n = fs.readFileSync('src/i18n.ts', 'utf8');
  for (const key of ['tab_call', 'status_offline', 'open_call_first', 'a11y_status_streaming', 'a11y_status_mobile'])
    assert.equal((i18n.match(new RegExp('^    ' + key + ':', 'gm')) || []).length, 9, key);
});
