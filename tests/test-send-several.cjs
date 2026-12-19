// #141 : plusieurs photos partent dans un seul message, plusieurs vidéos l'une après l'autre.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), vm = require('node:vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// ── Client Discord : les vraies fonctions d'envoi ──
function client({ fail = [], refuse = false } = {}) {
  const src = read('defaults/steamcord_client.js');
  const body = src.slice(src.indexOf('        async function uploadFileToChannel('), src.indexOf('        let MediaEngineStore, FluxDispatcher;'));
  const posts = [];
  class CloudUpload {
    constructor({ file }) { this.filename = file.name; this.on_ = {}; }
    on(e, f) { this.on_[e] = f; }
    upload() { this.uploadedFilename = 'cdn/' + this.filename; this.on_[fail.includes(this.filename) ? 'error' : 'complete'](); }
  }
  const ctx = { CloudUpload, window: {}, Vencord: { Webpack: { Common: {
    SnowflakeUtils: { fromTimestamp: () => 'n' },
    RestAPI: { post: async (p) => { if (refuse) throw { status: 403 }; posts.push(p); } },
  } } } };
  vm.runInNewContext(body + ';this.api={uploadFileToChannel,uploadOnly,postFiles}', ctx);
  return { ...ctx.api, posts };
}
test('client: several files make one message, in order', async () => {
  const c = client();
  const files = [await c.uploadOnly('7', { name: 'a.jpg' }), await c.uploadOnly('7', { name: 'b.jpg' })];
  assert.equal(c.posts.length, 0, 'uploading alone posts nothing');
  assert.equal(await c.postFiles('7', files), true);
  assert.equal(c.posts.length, 1);
  assert.equal(c.posts[0].url, '/channels/7/messages');
  assert.equal(JSON.stringify(c.posts[0].body.attachments), JSON.stringify([
    { id: '0', filename: 'a.jpg', uploaded_filename: 'cdn/a.jpg' }, { id: '1', filename: 'b.jpg', uploaded_filename: 'cdn/b.jpg' }]));
});
test('client: one file still works, failures are reported', async () => {
  const c = client({ fail: ['bad.jpg'] });
  assert.equal(await c.uploadFileToChannel('7', { name: 'a.jpg' }), true);
  assert.equal(c.posts[0].body.attachments.length, 1);
  assert.equal(await c.uploadFileToChannel('7', { name: 'bad.jpg' }), false);
  assert.equal(await c.uploadOnly('7', { name: 'bad.jpg' }), null);
  assert.equal(c.posts.length, 1);
  assert.equal(await client({ refuse: true }).postFiles('7', [{}]), false);
});

// ── Sélecteurs : les vrais composants, avec un React minimal ──
const compile = (f) => ts.transpileModule(read(f), { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'F' } }).outputText;
function mount(file, button, responses, extra = {}) {
  const calls = [], state = [];
  let cursor = 0, modal, closed = false;
  const react = {
    useState: (v) => { const i = cursor++; if (!(i in state)) state[i] = v; return [state[i], (n) => { state[i] = typeof n === 'function' ? n(state[i]) : n; }]; },
    useEffect: (f) => { if (!react.done) f(); },
  };
  const h = (type, props, ...children) => ({ type, props: { ...props, children } });
  const load = (f) => {
    const ctx = { exports: {}, h, F: 'F', require: (m) => mods[m], console, window: {}, ...extra };
    vm.runInNewContext(compile(f), ctx); return ctx.exports;
  };
  const mods = {
    react, '@decky/ui': { NavEntryPositionPreferences: { MAINTAIN_X: 2 }, Focusable: 'Focusable', ModalRoot: 'ModalRoot', showModal: (el) => { modal = el; } },
    '@decky/api': { call: async (m, ...a) => { calls.push([m, ...a]); return responses[m]?.(...a); } },
    '../i18n': { t: (k, v) => k + (v ? JSON.stringify(v) : '') }, './TextChat': { Btn: 'Btn' },
    './Icons': {}, './Styled': { ACCENT: '', IconBtn: 'IconBtn', focusHalo: () => ({}) }, './PagerBtn': { PagerBtn: 'PagerBtn' },
  };
  mods['./PickSeveral'] = load('src/components/PickSeveral.tsx');
  load(file)[button]({ channelId: '7' }).props.onClick();
  const all = () => {
    cursor = 0; const out = [];
    const walk = (n) => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n || typeof n !== 'object') { if (n != null && n !== false) out.push({ type: 'text', props: { text: String(n) } }); return; }
      out.push(n);
      if (n.type?.name === 'PickBar') walk(n.type(n.props)); else walk(n.props?.children);
    };
    walk(modal.type({ ...modal.props, closeModal: () => { closed = true; } })); react.done = true;
    return out;
  };
  const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => setImmediate(r)); };
  return { calls, settle, closed: () => closed,
    tiles: () => all().filter((n) => /Tile$/.test(n.type?.name || '')),
    bar: () => all().filter((n) => n.type === 'PagerBtn' && n.props.small),
    text: () => all().filter((n) => n.type === 'text').map((n) => n.props.text).join('|') };
}
class FileReader { readAsDataURL(b) { this.result = 'data:' + b; this.onload(); } }
const shots = (n) => Array.from({ length: n }, (_, i) => ({ strUrl: 's' + i, hHandle: i + 1, nAppID: 1, nCreated: 100 - i }));
const photo = (n, responses) => mount('src/components/ScreenshotPicker.tsx', 'ScreenshotPickerButton', responses, {
  FileReader, fetch: async (u) => ({ blob: async () => u.split('/').pop() }),
  SteamClient: { Screenshots: { GetAllAppsLocalScreenshots: async () => shots(n) } } });

test('photos: by default one press still sends at once', async () => {
  const p = photo(3, { post_screenshot: () => true });
  p.tiles(); await p.settle();
  assert.equal(p.tiles()[0].props.rank, undefined);
  p.tiles()[1].props.onClick(); await p.settle();
  assert.deepEqual(p.calls, [['post_screenshot', '7', 'data:s1']]);
  assert(p.closed());
});
test('photos: several in one message, in the order chosen', async () => {
  const p = photo(3, { upload_screenshot: (_, d) => ({ filename: d }), post_files: () => true });
  p.tiles(); await p.settle();
  p.bar()[0].props.onClick();
  assert.equal(p.bar()[1].props.disabled, true);
  p.tiles()[2].props.onClick(); p.tiles()[1].props.onClick(); p.tiles()[0].props.onClick(); p.tiles()[1].props.onClick();
  assert.deepEqual(p.tiles().map((x) => x.props.rank), [2, 0, 1]);
  p.bar()[1].props.onClick(); await p.settle();
  assert.equal(JSON.stringify(p.calls.at(-1)), JSON.stringify(['post_files', '7', [{ filename: 'data:s2' }, { filename: 'data:s0' }]]));
  assert.equal(p.calls.length, 3);
  assert(p.closed());
});
test('photos: a failed one stays selected, the others are sent once', async () => {
  const p = photo(3, { upload_screenshot: (_, d) => d === 'data:s1' ? null : { filename: d }, post_files: () => true });
  p.tiles(); await p.settle();
  p.bar()[0].props.onClick(); for (const i of [0, 1]) p.tiles()[i].props.onClick();
  p.bar()[1].props.onClick(); await p.settle();
  assert.equal(p.calls.at(-1)[2].length, 1);
  assert.equal(p.closed(), false);
  assert.deepEqual(p.tiles().map((x) => x.props.rank), [0, 1, 0]);
  assert.match(p.text(), /pick_failed\{"n":1\}/);
});
test('photos: ten at most', async () => {
  const p = photo(12, {});
  p.tiles(); await p.settle();
  p.bar()[0].props.onClick(); for (let i = 0; i < 12; i++) p.tiles()[i].props.onClick();
  assert.equal(p.tiles().filter((x) => x.props.rank).length, 10);
  assert.deepEqual(p.tiles().map((x) => x.props.busy), [...Array(10).fill(false), true, true]);
});
test('videos: one after the other, failures stay selected', async () => {
  const clips = ['a', 'b', 'c'].map((token) => ({ token, name: token, size: 1, mtime: 1, kind: 'file' }));
  const p = mount('src/components/ClipPicker.tsx', 'ClipPickerButton', { list_videos: () => clips, send_video: (_, tok) => tok !== 'b' });
  p.tiles(); await p.settle();
  p.bar()[0].props.onClick(); for (const i of [0, 1, 2]) p.tiles()[i].props.onClick();
  p.bar()[1].props.onClick(); await p.settle();
  assert.deepEqual(p.calls.slice(1).map((c) => c[2]), ['a', 'b', 'c']);
  assert.deepEqual(p.tiles().map((x) => x.props.rank), [0, 1, 0]);
  assert.equal(p.closed(), false);
});
