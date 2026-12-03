// Tiny Upstash Redis REST client (Vercel Storage env vars). Shared by the functions in api/.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const connected = () => !!(URL_ && TOKEN);

async function redis(cmd) {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || 'Redis error ' + r.status);
  return j.result;
}

const ITEMS = 'lodge:items';
async function allItems() {
  const flat = (await redis(['HGETALL', ITEMS])) || [];
  const items = [];
  for (let i = 0; i < flat.length; i += 2) { try { items.push(JSON.parse(flat[i + 1])); } catch (e) {} }
  return items;
}

module.exports = { redis, connected, allItems, ITEMS };
