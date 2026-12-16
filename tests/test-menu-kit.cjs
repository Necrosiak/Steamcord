// Menu en cartes : découpage « nom … valeur » des curseurs et libellés des 9 langues.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

const kit = read('components/Kit.tsx');
const body = /export function splitValue\(label: string\): \[string, string\] \{([\s\S]*?)\n\}/.exec(kit);
assert(body, 'splitValue introuvable');
const splitValue = new Function('label', body[1]);
assert.deepStrictEqual(splitValue('Assombrissement du fond : 78 %'), ['Assombrissement du fond', '78 %']);
assert.deepStrictEqual(splitValue('Voix 100 %'), ['Voix', '100 %']);
assert.deepStrictEqual(splitValue('Background dimming: 78%'), ['Background dimming', '78%']);
assert.deepStrictEqual(splitValue('Coupé'), ['Coupé', '']);

const reorder = read('i18n.ts').match(/^\s+dm_reorder: ".+"/gm) || [];
assert.strictEqual(reorder.length, 9, 'dm_reorder manque dans une langue');

// Le lanceur de conversations était affiché deux fois dans l'onglet Textuel.
assert.strictEqual(read('index.tsx').split('<ConversationShortcutsLauncher />').length - 1, 1);
console.log('menu kit: ok');
