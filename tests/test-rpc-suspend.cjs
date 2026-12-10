// #140 : au réveil, l'activité est renvoyée avec une date de début décalée du
// temps passé en veille, y compris quand le client a substitué le jeu.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "..", "defaults", "steamcord_client.js"), "utf8");
const a = src.indexOf("const paused = Number(data.paused_ms)");
const b = src.indexOf("const activity = data.game ?", a);
assert.ok(a > 0 && b > a, "bloc Rich Presence introuvable");
const body = src.slice(a, b).replace(/return;/g, "return undefined;");
const run = new Function("window", "data", "appId", "rpcName", "Date",
    body + "\nreturn startAt;");

function client() {
    let now = 1000;
    return { window: {}, clock: { now: () => now, set: v => { now = v; } } };
}

test("same Steam game after sleep: start comes from the shifted backend date", () => {
    const c = client();
    assert.strictEqual(run(c.window, { game: "Hades", started_at: 500, paused_ms: 0 }, "1", "Hades", c.clock), 500);
    assert.strictEqual(run(c.window, { game: "Hades", started_at: 500, paused_ms: 0 }, "1", "Hades", c.clock), undefined);
    assert.strictEqual(run(c.window, { game: "Hades", started_at: 60500, paused_ms: 60000 }, "1", "Hades", c.clock), 60500);
});

test("substituted game after sleep: client start moves by the sleep time", () => {
    const c = client();
    assert.strictEqual(run(c.window, { game: "Heroic", started_at: 1, paused_ms: 0 }, "9", "Celeste", c.clock), 1000);
    c.clock.set(5000);
    assert.strictEqual(run(c.window, { game: "Heroic", started_at: 1, paused_ms: 3000 }, "9", "Celeste", c.clock), 4000);
});

test("a new game restarts the client timer", () => {
    const c = client();
    run(c.window, { game: "Heroic", started_at: 1, paused_ms: 0 }, "9", "Celeste", c.clock);
    c.clock.set(9000);
    assert.strictEqual(run(c.window, { game: "Heroic", started_at: 1, paused_ms: 3000 }, "8", "Hades", c.clock), 9000);
});
