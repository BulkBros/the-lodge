// Weekly book-notes recap.
// GET /api/weekly-summary -> the recap for the most recent week that has closed (Sun–Sat, closing Saturday 5:00 PM ET).
// The first request after the week closes writes it (Claude summarizes each person's book notes from that week)
// and stores it in Redis; every later request just reads it. A Vercel cron hits this every Saturday evening so
// it is usually ready before anyone opens the page. Safe to call repeatedly: one write per week, capped attempts.

const Anthropic = require('@anthropic-ai/sdk');
const { redis, connected, allItems } = require('../lib/redis');

const PEOPLE = ['James', 'Maxwell'];
const MODEL = 'claude-opus-5-5';
const MAX_ATTEMPTS = 4;

// Eastern-time calendar helpers (same rules as the page).
function et(d) {
  const o = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hourCycle: 'h23' })
    .formatToParts(d).forEach(p => (o[p.type] = p.value));
  return { iso: `${o.year}-${o.month}-${o.day}`, h: +o.hour % 24, wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) };
}
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Sunday that starts the most recent closed week.
function latestClosedWeek(now) {
  const t = et(now), sunday = addDays(t.iso, -t.wd);
  return t.wd === 6 && t.h >= 17 ? sunday : addDays(sunday, -7);
}

const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '2–3 sentences on what this person learned this week.' },
    takeaways: { type: 'array', items: { type: 'string' }, description: '2–4 short, concrete takeaways in their own terms.' },
  },
  required: ['summary', 'takeaways'],
  additionalProperties: false,
};

const SYSTEM = [
  'You write the Saturday reading recap on a private accountability dashboard shared by two business partners, James and Maxwell.',
  'You will get one person\'s reading notes from the past week, grouped by book. Summarize what that person learned and is taking away.',
  'Use only what the notes say; do not add facts about the books that the notes do not contain. Keep their wording and ideas where you can.',
  'Write plainly and directly, in the third person by first name (e.g. "James is noticing…"). No hype, no motivational filler, no emoji.',
].join(' ');

async function summarizePerson(client, person, books) {
  const body = books.map(b => `Book: ${b.title} by ${b.author}\n` + b.notes.map(n => `- (${n.date}) ${n.text}`).join('\n')).join('\n\n');
  const msg = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: `${person}'s reading notes this week:\n\n${body}` }],
  });
  if (msg.stop_reason === 'refusal') throw new Error('refused');
  if (msg.stop_reason === 'max_tokens') throw new Error('cut off');
  const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const out = JSON.parse(text);
  return { summary: String(out.summary || '').trim(), takeaways: (out.takeaways || []).map(s => String(s).trim()).filter(Boolean).slice(0, 4) };
}

async function build(week) {
  const end = addDays(week, 6);
  const books = (await allItems()).filter(x => x.kind === 'books').map(x => x.data);
  const people = {};
  const attempts = Number(await redis(['INCR', `lodge:recap-attempts:${week}`]));
  await redis(['EXPIRE', `lodge:recap-attempts:${week}`, 60 * 60 * 24 * 14]);
  const lastTry = attempts >= MAX_ATTEMPTS;
  const client = new Anthropic({ timeout: 40 * 1000, maxRetries: 1 });

  await Promise.all(PEOPLE.map(async person => {
    const withNotes = books
      .filter(b => b.person === person)
      .map(b => ({ title: b.title, author: b.author, notes: (b.notes || []).filter(n => n.date >= week && n.date <= end).sort((a, c) => (a.createdAt || 0) - (c.createdAt || 0)) }))
      .filter(b => b.notes.length);
    const noteCount = withNotes.reduce((s, b) => s + b.notes.length, 0);
    const bookTitles = withNotes.map(b => b.title);
    if (!noteCount) { people[person] = { noteCount: 0, books: [] }; return; }
    try {
      people[person] = Object.assign({ noteCount, books: bookTitles, ai: true }, await summarizePerson(client, person, withNotes));
    } catch (e) {
      // Retry on a later request; on the last attempt, store the raw notes so the recap still shows something.
      if (!lastTry) throw e;
      people[person] = { noteCount, books: bookTitles, ai: false, summary: '', takeaways: withNotes.flatMap(b => b.notes.map(n => `${b.title}: ${n.text}`)).slice(0, 6) };
    }
  }));
  return { week, end, generatedAt: new Date().toISOString(), people };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
  if (!connected()) return res.status(500).json({ error: 'Storage is not connected to this project' });
  const week = latestClosedWeek(new Date());
  // Until the Anthropic key is added in Vercel, do nothing (and don't use up this week's attempts).
  if (!process.env.ANTHROPIC_API_KEY) return res.status(200).json({ status: 'no-key', week });
  const key = `lodge:recap:${week}`;
  try {
    const have = await redis(['GET', key]);
    if (have) return res.status(200).json(Object.assign({ status: 'ready' }, JSON.parse(have)));
    const attempts = Number((await redis(['GET', `lodge:recap-attempts:${week}`])) || 0);
    if (attempts >= MAX_ATTEMPTS) return res.status(200).json({ status: 'unavailable', week });
    // One writer at a time; others are told to check back shortly.
    const got = await redis(['SET', `lodge:recap-lock:${week}`, '1', 'NX', 'EX', '180']);
    if (!got) return res.status(202).json({ status: 'pending', week });
    try {
      const recap = await build(week);
      await redis(['SET', key, JSON.stringify(recap)]);
      return res.status(200).json(Object.assign({ status: 'ready' }, recap));
    } finally {
      await redis(['DEL', `lodge:recap-lock:${week}`]).catch(() => {});
    }
  } catch (e) {
    console.error('weekly-summary', week, e && (e.status || ''), e && e.message);
    return res.status(503).json({ status: 'pending', week });
  }
};
