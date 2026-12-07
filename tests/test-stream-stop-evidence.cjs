const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../defaults/steamcord_client.js'), 'utf8');
const start = source.indexOf('// BEGIN STREAM STOP EVIDENCE');
const end = source.indexOf('// END STREAM STOP EVIDENCE');
assert.ok(start > 0 && end > start, 'stream stop evidence block not found');
const context = { window: {} };
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);
const confirmed = context.window.__sc_streamStopConfirmed;

test('owner still in the channel without selfStream stops at once', () => {
  assert.equal(confirmed('call:10:42', { 42: { selfStream: false }, 7: {} }), true);
  assert.equal(confirmed('guild:1:10:42', { 42: {} }), true);
});
test('owner who left a channel whose other members are known stops at once', () => {
  assert.equal(confirmed('guild:1:10:42', { 7: { selfStream: true } }), true);
});
test('owner still streaming according to the voice state keeps the debounce', () => {
  assert.equal(confirmed('call:10:42', { 42: { selfStream: true } }), false);
});
test('empty or missing voice states (reconnecting) keep the debounce', () => {
  assert.equal(confirmed('call:10:42', {}), false);
  assert.equal(confirmed('call:10:42', undefined), false);
  assert.equal(confirmed('bad', { 42: {} }), false);
});
test('the poll consults the evidence before the three-miss debounce', () => {
  const poll = source.slice(end);
  assert.match(poll, /confirmed = window\.__sc_streamStopConfirmed\(key,/);
  assert.match(poll, /if \(confirmed \|\| miss >= 3\)/);
});
