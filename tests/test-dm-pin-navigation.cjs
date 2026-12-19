const fs = require('node:fs');
const assert = require('node:assert/strict');
const source = fs.readFileSync('src/components/DmPinButton.tsx', 'utf8');
// DOM focus does not validate Steam gamepad focus: never trap directions here.
assert.ok(!source.includes('onGamepadDirection='));
assert.ok(!source.includes('preventDefault('));
assert.ok(!source.includes('stopPropagation('));
assert.ok(source.includes('channel.pinned &&'));
assert.ok(source.includes('move(-1)'));
assert.ok(source.includes('move(1)'));
const text = fs.readFileSync('src/components/TextChat.tsx', 'utf8');
assert.match(text, /key=\{ch.id\} flow-children="row" navEntryPreferPosition=\{NavEntryPositionPreferences.MAINTAIN_X\}/);

// Up/down between two rows keeps the column. Without MAINTAIN_X, Steam returns
// to the last button used in the row (measured with the d-pad on a BC-250).
// Only exception: a chat message, always entered by its text (#132).
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.tsx') ? [`${dir}/${e.name}`] : []);
let rows = 0;
for (const file of walk('src')) {
  const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const m of code.matchAll(/flow-children="row"/g)) {
    if (code.slice(0, m.index).endsWith('data-msg-id={m.id} ')) continue;
    rows += 1;
    assert.ok(code.slice(m.index).startsWith('flow-children="row" navEntryPreferPosition={NavEntryPositionPreferences.MAINTAIN_X}'),
      `${file}: a row must keep the column (${code.slice(m.index, m.index + 80)})`);
  }
}
assert.ok(rows > 35, `only ${rows} rows found`);
console.log('Native navigation unblocked; pinned-only reorder controls present');

// A plain <div> is not a row for Steam: its buttons were only reachable up/down.
for (const [file, count] of [['src/components/Accounts.tsx', 2], ['src/index.tsx', 1], ['src/components/TextChat.tsx', 2]]) {
  const code = fs.readFileSync(file, 'utf8');
  assert.ok((code.match(/<Focusable flow-children="row" navEntryPreferPosition=\{NavEntryPositionPreferences\.MAINTAIN_X\} style=\{\{ display: "flex", (gap: 8|flexWrap: "wrap", gap: 6)/g) || []).length >= count, `${file}: button rows must be Focusable rows`);
}

// Steam goes to the nearest edge, height included: a button shorter than its
// neighbour is skipped by up and down. Small row buttons fill the row.
for (const [file, name] of [['Styled', 'MiniBtn'], ['ChannelBrowser', 'TinyIconBtn'], ['DmRow', 'DmCallBtn']]) {
  const code = fs.readFileSync(`src/components/${file}.tsx`, 'utf8');
  const body = code.slice(code.indexOf(`export function ${name}(`)).split('\n}\n')[0];
  assert.match(body, /alignSelf: "stretch"/, `${name} must fill its row`);
  assert.match(body, /height: "auto"/, `${name} must fill its row`);
}
