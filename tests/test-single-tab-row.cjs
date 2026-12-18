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
  assert.deepEqual(['online', 'streaming', 'idle', 'dnd', 'offline', 'invisible', 'unknown', undefined].map(m.statusId),
    ['online', 'online', 'idle', 'dnd', 'invisible', 'invisible', 'invisible', 'invisible']);
  assert.equal(m.statusLabel('offline'), 'status_offline');
  assert.deepEqual(['anna', '𝓐nna', '🎮 play', '', undefined].map(m.initial), ['A', '𝓐', '🎮', '', ''], 'an initial is never half a character');
});

test('every DM list draws the status dot (#146)', () => {
  for (const file of ['DmRow', 'DiscordExpanded', 'ConversationShortcuts'])
    assert.match(fs.readFileSync(`src/components/${file}.tsx`, 'utf8'), /<WithStatus status=/, file);
});

test('new labels exist in all nine languages', () => {
  const i18n = fs.readFileSync('src/i18n.ts', 'utf8');
  for (const key of ['tab_call', 'status_offline', 'open_call_first'])
    assert.equal((i18n.match(new RegExp('^    ' + key + ':', 'gm')) || []).length, 9, key);
});
