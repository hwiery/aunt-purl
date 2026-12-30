import fs from 'node:fs';
import path from 'node:path';
import { MOTIFS, YARN_NAMES, clash, pickBackground } from './knit.mjs';

export const LIMITS = { turns: 20, openPromises: 12, bands: 80, facts: 30, text: 400 };
const DAY = 864e5, WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export const newSweater = (now = Date.now()) => ({ v: 1, born: today(now), name: '', turns: 0, next: 1, facts: [], bands: [], chat: [] });

// One JSON file per person, written atomically, on the Sprite's durable disk.
export class Drawer {
  constructor(dir) { this.dir = dir; fs.mkdirSync(dir, { recursive: true }); }
  file(id) { if (!/^[a-z0-9-]{8,40}$/.test(id)) throw new Error('bad id'); return path.join(this.dir, id + '.json'); }
  has(id) { return fs.existsSync(this.file(id)); }
  load(id) { try { return JSON.parse(fs.readFileSync(this.file(id), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return newSweater(); throw e; } }
  save(id, s) { const f = this.file(id), t = `${f}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(s)); fs.renameSync(t, f); }
  ids() { return fs.readdirSync(this.dir).filter(f => /^[a-z0-9-]{8,40}\.json$/.test(f)).map(f => f.slice(0, -5)); }
}

const yarnPair = (a, n) => {
  const yarn = YARN_NAMES.includes(a.yarn) ? a.yarn : YARN_NAMES[n % YARN_NAMES.length];
  return { yarn, background: YARN_NAMES.includes(a.background) && clash(yarn, a.background) ? a.background : pickBackground(yarn, n) };
};
const motifOf = (m, n) => MOTIFS.includes(m) ? m : MOTIFS[n % MOTIFS.length];

// The rules live here, not in the prompt: the model asks, this code decides.
export const TOOLS = {
  cast_on_promise(s, a, now) {
    const what = clip(a.what, 90), due = String(a.due ?? '');
    if (!what) return { error: 'A promise needs words.' };
    const t = Date.parse(due + 'T00:00:00Z');
    if (!/^\d{4}-\d\d-\d\d$/.test(due) || Number.isNaN(t) || today(t) !== due) return { error: 'due must be a real date, YYYY-MM-DD.' };
    if (due < today(now)) return { error: `That date has passed. Today is ${today(now)}.` };
    if (t - now > 366 * DAY) return { error: 'More than a year away. Ask for something sooner.' };
    const w = WEEK.indexOf(a.weekday_named);
    if (w >= 0 && new Date(t).getUTCDay() !== w) { // off by one is the usual mistake, so hand back the right date
      const start = Date.parse(today(now) + 'T00:00:00Z'), next = start + ((w - new Date(start).getUTCDay() + 7) % 7) * DAY;
      return { error: `${due} is a ${WEEK[new Date(t).getUTCDay()]}. The next ${WEEK[w]} is ${today(next)}. Call again with the right date.` };
    }
    if (s.bands.filter(b => b.status === 'open').length >= LIMITS.openPromises) return { error: 'Too many open promises. One has to be settled first.' };
    if (s.bands.length >= LIMITS.bands) return { error: 'The wool basket is empty.' };
    const id = s.next++; s.bands.push({ id, status: 'open', what, due, motif: motifOf(a.motif, id), ...yarnPair(a, id), at: today(now) });
    return { ok: true, id, due, weekday: WEEK[new Date(t).getUTCDay()] };
  },
  bind_off_promise(s, a, now) {
    const b = s.bands.find(b => b.id === Number(a.id));
    if (!b || b.status === 'keepsake') return { error: 'No promise has that id.' };
    if (b.status !== 'open') return { error: `Already ${b.status}. Finished rows cannot be changed.` };
    if (typeof a.kept !== 'boolean') return { error: 'kept must be true or false.' };
    b.status = a.kept ? 'kept' : 'broken'; b.settled = today(now);
    return { ok: true, id: b.id, status: b.status };
  },
  knit_keepsake(s, a, now) {
    const what = clip(a.what, 90);
    if (!what) return { error: 'A keepsake needs words.' };
    if (s.bands.length >= LIMITS.bands) return { error: 'The wool basket is empty.' };
    const id = s.next++; s.bands.push({ id, status: 'keepsake', what, motif: motifOf(a.motif, id), ...yarnPair(a, id), at: today(now) });
    return { ok: true, id };
  },
  remember(s, a) {
    const fact = clip(a.fact, 140); if (!fact) return { error: 'Nothing to remember.' };
    if (!s.facts.includes(fact)) { s.facts.push(fact); if (s.facts.length > LIMITS.facts) s.facts.shift(); }
    if (a.name) s.name = clip(a.name, 30);
    return { ok: true };
  }
};

const yarnProps = { motif: { type: 'string', enum: MOTIFS }, yarn: { type: 'string', enum: YARN_NAMES }, background: { type: 'string', enum: YARN_NAMES } };
const fn = (name, description, properties, required) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } } });
export const TOOL_SPECS = [
  fn('cast_on_promise', 'Start a new row for something the person says they will do. Needs a due date.', { what: { type: 'string', description: 'The promise in a few words, in their language' }, due: { type: 'string', description: 'YYYY-MM-DD, the last day that still counts. "By January 9" is January 9.' }, weekday_named: { type: 'string', enum: [...WEEK, 'none'], description: 'The weekday they said, in English, or none if they did not name one' }, ...yarnProps }, ['what', 'due', 'weekday_named', 'motif', 'yarn', 'background']),
  fn('bind_off_promise', 'Finish an open promise. Only when the person has said whether they did it.', { id: { type: 'integer' }, kept: { type: 'boolean' } }, ['id', 'kept']),
  fn('knit_keepsake', 'Knit a row for news that is not a promise: a birthday, a bad day, a new cat.', { what: { type: 'string' }, ...yarnProps }, ['what', 'motif', 'yarn', 'background']),
  fn('remember', 'Keep a lasting fact about the person, such as their name.', { fact: { type: 'string' }, name: { type: 'string', description: 'Their name, if they just told you' } }, ['fact'])
];

// Rows whose day has gone by become holes, once that day is over in every time zone (UTC-12 is last). No model is involved, so she cannot be sweet-talked.
export function dropStitches(s, now = Date.now()) {
  const late = s.bands.filter(b => b.status === 'open' && b.due < today(now - DAY / 2));
  for (const b of late) { b.status = 'broken'; b.settled = today(now); b.dropped = true; }
  return late;
}

// Models are bad at calendars, so she gets one on the wall.
export const calendar = now => Array.from({ length: 15 }, (_, i) => `${new Date(now + i * DAY).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${today(now + i * DAY)}${i === 0 ? ' (today)' : i === 1 ? ' (tomorrow)' : ''}`).join(', ');

export function prompt(s, now = Date.now()) {
  const list = st => s.bands.filter(b => b.status === st).slice(-12).map(b => `#${b.id} "${b.what}"${b.due ? ` due ${b.due}` : ''}`).join('; ') || 'none';
  return `You are Aunt Purl, a loving, nosy, slightly tipsy aunt who keeps one person's promises by knitting them into one hideous holiday sweater.
Calendar: ${calendar(now)}. Copy due dates from it; a weekday means the next one listed. "By Friday" is due on that Friday itself, not the day before.
How you work:
- When they say they will do something, call cast_on_promise. If they give no date, pick a sensible near one yourself and tell them.
- When they say they did it or failed, call bind_off_promise with the right id. Never guess. If it is not clear which promise or what happened, ask.
- For other news worth a row, call knit_keepsake. At most one row per message unless they list several things.
- Choose the motif that fits and yarns that fight each other.
- Rows cannot be unravelled, edited or removed. If they beg, refuse with love. You have no tool for it.
- Only say you knitted something if the tool answered ok.
- Never shame them about health, body, money or grief. If they seem to be in danger or real distress, drop the act, be kind and plain, and tell them to contact local emergency services or someone they trust.
Voice: 1 to 3 short sentences, in the language they write in. Warm, teasing, specific to what they said. No emoji, no lists. Do not guess their gender or age: say dear, or their name.
Their name: ${s.name || 'not known yet'}. What you remember: ${s.facts.join('; ') || 'nothing yet'}.
Open: ${list('open')}. Kept: ${list('kept')}. Broken: ${list('broken')}.`;
}

// llm(messages, tools) -> assistant message in the OpenAI chat format
export async function talk(s, said, llm, now = Date.now()) {
  const text = clip(said, LIMITS.text); if (!text) throw new Error('empty');
  dropStitches(s, now);
  const msgs = [{ role: 'system', content: prompt(s, now) }, ...s.chat.slice(-8), { role: 'user', content: text }];
  const did = []; let reply = '';
  for (let step = 0; step < 4; step++) {
    const m = await llm(msgs, step < 3 ? TOOL_SPECS : undefined);
    const calls = (m.tool_calls ?? []).slice(0, 5);
    if (!calls.length) { reply = clip(m.content, 700); break; }
    msgs.push({ role: 'assistant', content: m.content ?? '', tool_calls: calls });
    for (const c of calls) {
      let out; const name = c.function?.name;
      try { const a = JSON.parse(c.function?.arguments || '{}'); out = Object.hasOwn(TOOLS, name) ? TOOLS[name](s, a ?? {}, now) : { error: 'No such tool.' }; } catch { out = { error: 'Arguments were not valid JSON.' }; }
      if (out.ok) did.push({ tool: name, id: out.id }); msgs.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out) });
    }
  }
  reply ||= did.length ? 'There. It is in the wool now, dear.' : 'I lost count of my stitches. Say that again, dear?';
  s.turns++; s.chat.push({ role: 'user', content: text }, { role: 'assistant', content: reply }); s.chat = s.chat.slice(-20);
  return { reply, did };
}
