// The model is reached through a Sprites connector. No key is ever on this machine.
const ROOT = process.env.SPRITE_GATEWAY ?? 'http://sprite.internal/v1/gateway';
// Tried in order. These cost nothing on OpenRouter, but share a busy pool, so there is always a next one.
export const MODELS = (process.env.AUNT_MODEL ?? 'nvidia/nemotron-3-ultra-550b-a55b:free,nvidia/nemotron-3.5-lightning:free,google/gemma-4-31b-it:free').split(',');
export const MODEL = MODELS[0];
let base = process.env.AUNT_LLM_BASE;
export async function findBase(get = fetch) {
  if (base) return base;
  const r = await get(`${ROOT}/list`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`gateway list ${r.status}`);
  const c = ((await r.json()).connections ?? []).find(c => /openrouter/i.test(`${c.provider} ${c.name} ${c.gateway_base_url}`));
  if (!c?.gateway_base_url) throw new Error('This Sprite has no OpenRouter connector.');
  return base = c.gateway_base_url.replace(/\/$/, '').replace(/\/v1$/, '') + '/v1';
}
export async function llm(messages, tools, get = fetch) {
  const b = await findBase(); let last;
  for (const model of MODELS) {
    const body = { model, messages, max_tokens: 1500, temperature: .8, ...(process.env.AUNT_REASONING ? { reasoning_effort: process.env.AUNT_REASONING } : {}), ...(tools ? { tools, tool_choice: 'auto' } : {}) };
    try {
      const r = await get(`${b}${process.env.AUNT_LLM_PATH ?? '/chat/completions'}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
      if (!r.ok) throw new Error(`model ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const m = (await r.json()).choices?.[0]?.message; if (!m || !(m.content || m.tool_calls?.length)) throw new Error('model gave no message'); return m;
    } catch (e) { last = e; console.error(new Date().toISOString(), model, e.message); }
  }
  throw last;
}
