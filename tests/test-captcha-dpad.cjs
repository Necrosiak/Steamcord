// #147 : la croix doit déplacer le pointeur du captcha, quel que soit le build
// de Steam. On monte le vrai composant et on lui envoie les deux signatures.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), vm = require('node:vm');
const src = (f) => path.join(__dirname, '../src', f);
function load(file, req, extra = {}) {
  const ctx = { exports: {}, require: req, console, ...extra };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(src(file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'F' },
  }).outputText, ctx);
  return ctx.exports;
}
const dpad = load('dpad.ts');

async function mount() {
  let emit, tick, modal;
  const refs = [], clicks = [];
  const frame = { img: 'x', x: 100, y: 100, w: 400, h: 200, challenge: true };
  const mods = {
    '@decky/ui': { showModal: (el) => { modal = el; } },
    '@decky/api': { call: async (m, ...a) => {
      if (m === 'captcha_frame') return frame;
      if (m === 'captcha_click') clicks.push(a);
      return {};
    } },
    react: {
      // frame est le premier useState : il est fourni d'emblée.
      useState: (() => { let n = 0; return (v) => [n++ === 0 ? frame : v, () => {}]; })(),
      useRef: (v) => { const r = { current: v }; refs.push(r); return r; },
      useEffect: (f) => { f(); },
    },
    '../i18n': { t: (k) => k }, '../dpad': dpad,
    '../loginCompletion': { loginCompleted: () => false }, './Styled': {},
  };
  const h = (type, props) => ({ type, props });
  const { openCaptchaSolver } = load('components/CaptchaSolver.tsx', (m) => mods[m], {
    h, F: 'F', setTimeout: () => 0, clearTimeout() {}, clearInterval() {},
    setInterval: (f) => { tick = f; return 1; },
    window: { SteamClient: { Input: { RegisterForControllerInputMessages: (cb) => { emit = cb; return () => {}; } } } },
  });
  openCaptchaSolver();
  modal.type(modal.props);
  await new Promise((r) => setImmediate(r));
  const cursor = refs[0];
  assert.deepEqual({ ...cursor.current }, { x: 300, y: 200 });
  return { emit: (...a) => emit(...a), tick: () => tick(), cursor, clicks };
}

const recent = (m, id, on) => m.emit(0, id, on);
const old = (m, id, on) => m.emit([{ nA: id, bS: on }]);
for (const [name, send, ids] of [
  ['left stick codes (20-23)', recent, { up: 20, down: 21, left: 22, right: 23 }],
  ['D-pad codes (4-7)', old, { up: 4, right: 5, down: 6, left: 7 }],
]) {
  test(`${name}: each direction moves the pointer, release stops it`, async () => {
    for (const [dir, sx, sy] of [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]]) {
      const m = await mount();
      send(m, ids[dir], true); m.tick();
      const { x, y } = m.cursor.current;
      assert.deepEqual([Math.sign(x - 300), Math.sign(y - 200)], [sx, sy], dir);
      send(m, ids[dir], false); m.tick();
      assert.deepEqual({ ...m.cursor.current }, { x, y }, `${dir} released`);
    }
  });
  test(`${name}: A clicks where the pointer is, other buttons do nothing`, async () => {
    const m = await mount();
    for (const id of [1, 2, 3, 30, 31]) send(m, id, true);
    m.tick();
    assert.deepEqual({ ...m.cursor.current }, { x: 300, y: 200 });
    send(m, 0, true);
    assert.deepEqual(m.clicks, [[300, 200]]);
  });
}
