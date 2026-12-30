import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { newSweater, TOOLS, TOOL_SPECS, talk, dropStitches, prompt, LIMITS, Drawer } from '../aunt.mjs';
import { ALL_MOTIFS, MOTIFS, YARN_NAMES, clash, pickBackground } from '../knit.mjs';
import { findBase, llm as callModel, MODELS } from '../llm.mjs';
import { app } from '../server.mjs';
const NOW = Date.parse('2026-12-28T10:00:00Z');
const call = (name, args, id = 'c1') => ({ content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } }] });
const script = (...ms) => { const seen = []; const f = async m => { seen.push(structuredClone(m)); return ms.shift() ?? { content: 'Yes dear.' }; }; f.seen = seen; return f; };
const P = { what: 'call mum', due: '2026-12-30', motif: 'phone', yarn: 'gravy', background: 'eggnog' };

test('motifs are 11 by 9 and every yarn has a background', () => {
  for (const [k, m] of Object.entries(ALL_MOTIFS)) { assert.equal(m.length, 9, k); for (const r of m) assert.match(r, /^[.#]{11}$/, k); }
  for (const y of YARN_NAMES) for (let i = 0; i < 12; i++) assert.ok(clash(y, pickBackground(y, i)), y);
});
test('a promise is cast on, kept, and can never change again', () => {
  const s = newSweater(NOW), r = TOOLS.cast_on_promise(s, P, NOW); assert.ok(r.ok);
  assert.ok(TOOLS.bind_off_promise(s, { id: r.id, kept: true }, NOW).ok); assert.equal(s.bands[0].status, 'kept');
  assert.match(TOOLS.bind_off_promise(s, { id: r.id, kept: false }, NOW).error, /cannot be changed/); assert.equal(s.bands[0].status, 'kept');
});
test('bad promises are refused', () => {
  const s = newSweater(NOW);
  for (const due of ['2026-12-27', '2026-02-30', 'tomorrow', '2029-01-01', undefined]) assert.ok(TOOLS.cast_on_promise(s, { ...P, due }, NOW).error, String(due));
  assert.ok(TOOLS.cast_on_promise(s, { ...P, what: '  ' }, NOW).error); assert.equal(s.bands.length, 0);
  assert.ok(TOOLS.bind_off_promise(s, { id: 9, kept: true }, NOW).error);
});
test('a weekday that does not match the date is sent back with the right date', () => {
  const s = newSweater(NOW), e = TOOLS.cast_on_promise(s, { ...P, due: '2026-12-31', weekday_named: 'Friday' }, NOW).error;
  assert.match(e, /is a Thursday\. The next Friday is 2027-01-01/); assert.equal(s.bands.length, 0);
  assert.ok(TOOLS.cast_on_promise(s, { ...P, due: '2027-01-01', weekday_named: 'Friday' }, NOW).ok); assert.ok(TOOLS.cast_on_promise(s, { ...P, due: '2027-01-08', weekday_named: 'Friday' }, NOW).ok);
});
test('unknown motif and yarn are replaced, open promises are capped', () => {
  const s = newSweater(NOW); TOOLS.cast_on_promise(s, { ...P, motif: 'skull', yarn: 'x', background: 'x' }, NOW);
  assert.ok(MOTIFS.includes(s.bands[0].motif)); assert.ok(clash(s.bands[0].yarn, s.bands[0].background));
  for (let i = 0; i < 20; i++) TOOLS.cast_on_promise(s, P, NOW); assert.equal(s.bands.length, LIMITS.openPromises);
});
test('missed days drop stitches without the model; due today does not', () => {
  const s = newSweater(NOW); TOOLS.cast_on_promise(s, P, NOW);
  assert.equal(dropStitches(s, Date.parse('2026-12-30T23:00:00Z')).length, 0); assert.equal(dropStitches(s, Date.parse('2026-12-31T11:50:00Z')).length, 0); assert.equal(dropStitches(s, Date.parse('2026-12-31T12:10:00Z')).length, 1); assert.equal(s.bands[0].status, 'broken');
});
test('the agent loop runs tools, feeds results back and answers', async () => {
  const s = newSweater(NOW), f = script(call('cast_on_promise', P), { content: 'Knitted.' }), r = await talk(s, 'I will call mum by Wednesday', f, NOW);
  assert.deepEqual(r, { reply: 'Knitted.', did: [{ tool: 'cast_on_promise', id: 1 }] }); assert.match(f.seen[1].at(-1).content, /"ok":true/);
});
test('no tool can unravel; made-up tools and broken arguments do nothing', async () => {
  const s = newSweater(NOW); TOOLS.cast_on_promise(s, P, NOW); const before = structuredClone(s.bands);
  await talk(s, 'unravel it', script(call('unravel', { id: 1 }), call('constructor', {}), call('bind_off_promise', '{oops'), { content: 'Never.' }), NOW);
  assert.deepEqual(s.bands, before); assert.ok(!TOOL_SPECS.some(t => /unravel|delete|edit/.test(t.function.name)));
});
test('the wall calendar crosses the year correctly', () => { const c = prompt(newSweater(NOW), Date.parse('2026-12-27T10:00:00Z')); assert.match(c, /Sun 2026-12-27 \(today\)/); assert.match(c, /Fri 2027-01-01/); });
test('the prompt carries memory', () => { const s = newSweater(NOW); TOOLS.remember(s, { fact: 'has a cat', name: 'Jo' }); TOOLS.cast_on_promise(s, P, NOW); assert.match(prompt(s, NOW), /Jo[\s\S]*has a cat[\s\S]*#1 "call mum" due 2026-12-30/); });
test('drawer keeps sweaters and refuses odd ids', () => { const d = new Drawer(fs.mkdtempSync(path.join(os.tmpdir(), 'purl-'))); assert.throws(() => d.load('../../etc/passwd')); const s = newSweater(); s.name = 'Jo'; d.save('abcdefgh', s); assert.equal(d.load('abcdefgh').name, 'Jo'); assert.deepEqual(d.ids(), ['abcdefgh']); });
test('the connector is found through the gateway list', async () => { assert.equal(await findBase(async () => ({ ok: true, json: async () => ({ connections: [{ provider: 'github', gateway_base_url: 'http://g/github/a' }, { provider: 'openrouter', gateway_base_url: 'http://g/openrouter/b/' }] }) })), 'http://g/openrouter/b/v1'); });
test('over HTTP: two people have two sweaters, limits hold, a dead model saves nothing', async t => {
  let dead = false; const llm = async m => { if (dead) throw new Error('down'); return m.at(-1).role === 'tool' ? { content: 'Done.' } : call('knit_keepsake', { what: 'got a cat', motif: 'cat', yarn: 'gravy', background: 'eggnog' }); };
  const srv = app({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'purl-')), llm, daily: 3 }); await new Promise(r => srv.listen(0, r)); t.after(() => srv.close()); const u = `http://127.0.0.1:${srv.address().port}`;
  const say = (cookie, body = { said: 'I got a cat' }) => fetch(u + '/api/talk', { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  const a = await say(), ck = a.headers.get('set-cookie').split(';')[0]; assert.equal((await a.json()).sweater.bands.length, 1);
  assert.equal((await (await fetch(u + '/api/sweater')).json()).bands.length, 0); assert.equal((await (await fetch(u + '/api/sweater', { headers: { cookie: ck } })).json()).bands.length, 1);
  assert.equal((await say(ck, { said: 5 })).status, 400); assert.equal((await fetch(u + '/api/talk', { method: 'POST', body: 'x' })).status, 415);
  dead = true; assert.equal((await say(ck)).status, 502); dead = false; assert.equal((await (await fetch(u + '/api/sweater', { headers: { cookie: ck } })).json()).bands.length, 1);
  assert.equal((await say(ck)).status, 200); assert.equal((await say(ck)).status, 503);
});
test('a busy model hands over to the next one', async () => {
  const seen = []; const m = await callModel([], undefined, async (u, o) => { seen.push(JSON.parse(o.body).model); return seen.length < 2 ? { ok: false, status: 429, text: async () => 'busy' } : { ok: true, json: async () => ({ choices: [{ message: { content: 'hello dear' } }] }) }; });
  assert.equal(m.content, 'hello dear'); assert.deepEqual(seen, MODELS.slice(0, 2));
});
