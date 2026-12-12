// Shared storage for The Lodge, backed by Upstash Redis (connected through Vercel Storage).
// GET    /api/items          -> [{ id, kind, data }]
// POST   /api/items          body: [{ id, kind, data, updated_at }]  (upsert)
// DELETE /api/items?id=<id>  (remove one item)
// All items live in one Redis hash: field = item id, value = JSON of the item.

const { redis, connected, allItems, ITEMS } = require('../lib/redis');

const KINDS = ['checkins', 'books', 'posts', 'challenges', 'thoughts', 'drafts', 'days', 'categories', 'cadence'];
const MAX_ITEM = 200000; // characters per item, far above anything the page writes

const validItem = x => x && typeof x.id === 'string' && x.id.length > 0 && x.id.length <= 200 && KINDS.includes(x.kind) && x.data && typeof x.data === 'object';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!connected()) return res.status(500).json({ error: 'Storage is not connected to this project' });
  try {
    if (req.method === 'GET') return res.status(200).json(await allItems());
    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      if (!Array.isArray(body) || !body.length || body.length > 2000) return res.status(400).json({ error: 'Expected a list of items' });
      const args = ['HSET', ITEMS];
      for (const x of body) {
        if (!validItem(x)) return res.status(400).json({ error: 'Bad item' });
        const v = JSON.stringify({ id: x.id, kind: x.kind, data: x.data, updated_at: x.updated_at || new Date().toISOString() });
        if (v.length > MAX_ITEM) return res.status(413).json({ error: 'Item too large' });
        args.push(x.id, v);
      }
      await redis(args);
      return res.status(201).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const id = req.query && req.query.id;
      if (typeof id !== 'string' || !id) return res.status(400).json({ error: 'Missing id' });
      await redis(['HDEL', ITEMS, id]);
      return res.status(204).end();
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    return res.status(502).json({ error: 'Storage unavailable' });
  }
};
