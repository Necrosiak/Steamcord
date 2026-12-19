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

// #146 : l'enveloppe de l'en-tête est le seul accès aux conversations du panneau.
assert.strictEqual(read('index.tsx').split('onClick={openConversationShortcuts}').length - 1, 1);

// Accessibilité : chaque image a un texte (vide si décorative), les listes
// annoncent leur réglage, et les options de contraste et d'animation de Steam comptent.
for (const f of fs.readdirSync(path.join(__dirname, '..', 'src'), { recursive: true }).filter((f) => f.endsWith('.tsx'))) {
  const src = read(f);
  for (const m of src.matchAll(/<img\s/g))
    assert(/\salt=/.test(src.slice(m.index, src.indexOf('/>', m.index))), `${f} : image sans alt`);
}
assert(/<FieldName\.Provider value=/.test(kit) && /useContext\(FieldName\)/.test(kit));
assert(kit.includes('prefers-contrast: more') && kit.includes('prefers-reduced-motion: reduce'));
assert(read('qamUi.tsx').includes('className="sc-ui"'));
assert(/onDismount\(\) \{[^}]*expandedView\?\.Close\(\)/.test(read('index.tsx')), 'vue agrandie fermée au déchargement');
// Steam donne parfois deux noms à une classe : un seul doit finir dans le sélecteur.
const cls = new Function('map', 'key', 'return ' + /const cls = \(map: any, key: string\) => (.+);/.exec(kit)[1]);
assert.strictEqual(cls({ Field: 'Aa- Bb-' }, 'Field'), '.Aa-');
assert.strictEqual(cls({}, 'Field'), '.sc-absent');
assert(kit.includes('.sc-slider .SliderTrack.SliderTrack { --left-track-color: ${ACCENT}; }'));
console.log('menu kit: ok');
