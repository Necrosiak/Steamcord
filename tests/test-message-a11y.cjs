// #132: messages and DM rows must say what they are to a screen reader.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const test = require('node:test');

const T = {
  a11y_msg: '{author}, {time}', a11y_msg_reply: 'reply to {name}',
  a11y_msg_attach_one: '1 attachment', a11y_msg_attach: '{count} attachments',
};
const t = (k, vars) => { let s = T[k] ?? k; for (const v in vars || {}) s = s.replace(`{${v}}`, String(vars[v])); return s; };

function loadTextChat() {
  const any = new Proxy(function () {}, { get: (_t, p) => (p === Symbol.toPrimitive ? () => '' : any), apply: () => any });
  const React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (v) => [v, () => {}], useEffect: () => {}, useRef: () => ({ current: null }),
    useMemo: (f) => f(), useCallback: (f) => f, Fragment: 'frag' };
  const mod = { exports: {} };
  const req = (n) => n === 'react' ? React : n.endsWith('/i18n') ? { t, errText: String } : any;
  const src = fs.readFileSync('src/components/TextChat.tsx', 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(js, { module: mod, exports: mod.exports, require: req, console, setTimeout, clearTimeout, Date, Intl, window: {}, document: {} });
  return mod.exports;
}

const chat = loadTextChat();

test('message label gives author, reply, text and attachments', () => {
  const m = { author: 'Sam', ts: null, content: 'see you <@1> <:wave:42>', mentions: { 1: 'Alex' },
    reply_to: { author: 'Alex', content: 'hi' }, images: [{}, {}], files: 0 };
  assert.equal(chat.messageLabel(m), 'Sam, reply to Alex: see you @Alex :wave:, 2 attachments');
});

test('message without text still names its author and single attachment', () => {
  assert.equal(chat.messageLabel({ author: 'Sam', ts: null, content: '', images: [{}], files: 0 }), 'Sam: 1 attachment');
  assert.equal(chat.messageLabel({ author: 'Sam', ts: null, content: 'hello', images: [], files: 0 }), 'Sam: hello');
});

test('unresolved mentions never read out raw ids', () => {
  assert.equal(chat.spokenContent('hey <@123> in <#9>', {}), 'hey @? in #?');
});

test('messages with controls get their own labelled stop before the controls', () => {
  const src = fs.readFileSync('src/components/TextChat.tsx', 'utf8');
  assert.match(src, /<Btn noFocusRing aria-label=\{spoken\} preferredFocus=\{preferred\} style=\{MSG_HEAD_STYLE\}>/);
  assert.ok(src.indexOf('style={MSG_HEAD_STYLE}>') < src.indexOf('          {tail}\n        </Focusable>\n      </Focusable>'));
  assert.match(src, /label=\{t\("a11y_reply_to", \{ name: m.author \|\| "\?" \}\)\}/);
  assert.match(src, /label=\{t\("a11y_react_to", \{ name: m.author \|\| "\?" \}\)\}/);
});

test('right goes to a message controls, up and down go message to message', () => {
  const src = fs.readFileSync('src/components/TextChat.tsx', 'utf8');
  const row = src.indexOf('<Focusable data-msg-id={m.id} flow-children="row"');
  assert.ok(row > 0);
  assert.ok(src.indexOf('navEntryPreferPosition={NavEntryPositionPreferences.FIRST}', row) > row);
  const head = src.indexOf('style={MSG_HEAD_STYLE}>', row);
  const group = src.indexOf('<Focusable flow-children="column"\n', row);
  assert.ok(head > row && group > head);
});

test('DM controls carry the conversation name', () => {
  const pin = fs.readFileSync('src/components/DmPinButton.tsx', 'utf8');
  for (const k of ['a11y_dm_pin', 'a11y_dm_unpin', 'a11y_dm_up', 'a11y_dm_down']) assert.ok(pin.includes(`"${k}"`) || pin.includes(`'${k}'`), k);
  const dm = fs.readFileSync('src/components/DMBrowser.tsx', 'utf8');
  assert.match(dm, /t\("a11y_dm_join", \{ name: ch.name \}\) : t\("a11y_dm_call", \{ name: ch.name \}\)/);
});

test('new labels exist in all nine languages', () => {
  const i18n = fs.readFileSync('src/i18n.ts', 'utf8');
  for (const key of ['a11y_msg', 'a11y_msg_reply', 'a11y_msg_attach_one', 'a11y_msg_attach', 'a11y_reply_to',
    'a11y_react_to', 'a11y_dm_call', 'a11y_dm_join', 'a11y_dm_pin', 'a11y_dm_unpin', 'a11y_dm_up', 'a11y_dm_down'])
    assert.equal((i18n.match(new RegExp('    ' + key + ':', 'g')) || []).length, 9, key);
});

test('a message only continues the previous one for the same author, soon after, outside a reply', () => {
  const at = (min, extra) => ({ author: 'Sam', author_id: '1', ts: new Date(Date.UTC(2026, 0, 1, 10, min)).toISOString(), ...extra });
  assert.equal(chat.continuesPrevious(at(0), at(2)), true);
  assert.equal(chat.continuesPrevious(undefined, at(2)), false);
  assert.equal(chat.continuesPrevious(at(0), at(6)), false);
  assert.equal(chat.continuesPrevious(at(0), at(2, { author_id: '2' })), false);
  assert.equal(chat.continuesPrevious(at(0), at(2, { reply_to: { author: 'Alex', content: 'hi' } })), false);
  assert.equal(chat.continuesPrevious(at(0), at(2, { ts: null })), false);
});
