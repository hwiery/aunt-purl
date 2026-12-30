import http from 'node:http';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Drawer, talk, dropStitches, LIMITS, today } from './aunt.mjs';
import { ALL_MOTIFS, YARNS } from './knit.mjs';
import { llm as realLlm, MODEL } from './llm.mjs';

export function app({ dir = process.env.AUNT_DATA ?? './data', llm = realLlm, daily = Number(process.env.AUNT_DAILY ?? 150) } = {}) {
  const drawer = new Drawer(dir), page = fs.readFileSync(new URL('./public/index.html', import.meta.url)), busy = new Set(); let day = '', used = 0;
  const view = s => ({ born: s.born, name: s.name, today: today(), turnsLeft: Math.max(0, LIMITS.turns - s.turns), bands: s.bands, chat: s.chat.slice(-6) });
  const send = (res, code, o, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(o)); };
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let id = /(?:^|;\s*)purl=([a-f0-9-]{36})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1], cookie = {};
      if (!id) { id = randomUUID(); cookie = { 'set-cookie': `purl=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax` }; }
      if (req.method === 'GET' && url.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:", 'x-content-type-options': 'nosniff', ...cookie }); return res.end(page); }
      if (req.method === 'GET' && url.pathname === '/api/wool') return send(res, 200, { motifs: ALL_MOTIFS, yarns: YARNS, model: MODEL });
      if (req.method === 'GET' && url.pathname === '/api/sweater') { const s = drawer.load(id); if (dropStitches(s).length) drawer.save(id, s); return send(res, 200, view(s), cookie); }
      if (req.method === 'POST' && url.pathname === '/api/talk') {
        if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return send(res, 415, { error: 'JSON only.' });
        let raw = ''; for await (const c of req) { raw += c; if (raw.length > 4000) return send(res, 413, { error: 'That is a novel, dear. Shorter.' }); }
        let said; try { said = JSON.parse(raw).said; } catch { return send(res, 400, { error: 'Bad JSON.' }); }
        if (typeof said !== 'string' || !said.trim()) return send(res, 400, { error: 'Say something, dear.' });
        if (busy.has(id)) return send(res, 429, { error: 'One row at a time, dear.' });
        const s = drawer.load(id);
        if (s.turns >= LIMITS.turns) return send(res, 429, { error: 'My fingers hurt. This demo gives everyone 20 messages. Your sweater stays here.' });
        if (day !== today()) { day = today(); used = 0; }
        if (used >= daily) return send(res, 503, { error: 'I have run out of wool for today. Come back tomorrow.' });
        busy.add(id); used++;
        try { const out = await talk(s, said, llm); drawer.save(id, s); return send(res, 200, { ...out, sweater: view(s) }, cookie); }
        catch (e) { console.error(new Date().toISOString(), e.message); return send(res, 502, { error: 'I dropped my needles. Nothing was knitted. Try again.' }); }
        finally { busy.delete(id); }
      }
      send(res, 404, { error: 'Not in this drawer.' });
    } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Tangled.' }); else res.end(); }
  });
}
if (process.argv[1] === new URL(import.meta.url).pathname) { const port = Number(process.env.PORT ?? 8080); app().listen(port, () => console.log(`Aunt Purl is in, port ${port}`)); }
