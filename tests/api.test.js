import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startMock } from './mock-sarvam.js';
import { start } from '../scripts/dev.js';
import { isPrivate, extract } from '../api/_lib/article.js';
import { parseJson } from '../api/_lib/sarvam.js';
import { parseFeed, brief } from '../api/_lib/feeds.js';
import { cleanQuiz } from '../api/_lib/prompts.js';
import { SHELF, GO_FIRST, GO_ROUTE } from '../public/js/shelf.js';

let mock, app, base;
before(async () => { mock = await startMock(); process.env.SARVAM_BASE_URL = mock.url; process.env.SARVAM_API_KEY = 'test-key'; app = await start(0); base = `http://localhost:${app.address().port}`; });
after(() => { app.close(); mock.server.close(); });
const post = async (path, body, headers = {}) => { const r = await fetch(base + '/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };

test('makes a piece from a topic and removes long dashes', async () => {
  const [status, data] = await post('generate', { kind: 'topic', topic: 'monsoon' });
  assert.equal(status, 200); assert.equal(data.piece.bites.length, 5); assert.equal(data.piece.quiz.length, 4);
  assert.doesNotMatch(JSON.stringify(data), /[\u2013\u2014]/);
  assert.equal(mock.seen.at(-1).key, 'test-key'); assert.equal(mock.seen.at(-1).body.model, 'sarvam-105b');
});
test('a placeholder answer is rejected and the backup model is used', async () => {
  const other = await startMock({ refuseSchema: true, stubs: 1 }); process.env.SARVAM_BASE_URL = other.url;
  const [status] = await post('generate', { kind: 'topic', topic: 'monsoon' });
  process.env.SARVAM_BASE_URL = mock.url; other.server.close();
  assert.equal(status, 200); assert.deepEqual(other.seen.map((s) => s.body.model), ['sarvam-105b', 'sarvam-105b', 'gemma4']);
});
test('speech and translation use the documented fields', async () => {
  assert.equal((await post('speak', { text: 'hi', language: 'ta-IN', speaker: 'nobody' }))[0], 200);
  assert.deepEqual([mock.seen.at(-1).body.language_code, mock.seen.at(-1).body.speaker], ['ta-IN', 'shubh']);
  await post('translate', { texts: ['a'.repeat(1200)], target: 'hi-IN' });
  assert.equal(mock.seen.at(-1).body.model, 'sarvam-translate:v1');
});
test('transcribes a recording', async () => {
  const r = await fetch(base + '/api/transcribe', { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: Buffer.alloc(2000) });
  assert.equal(r.status, 200); assert.ok((await r.json()).transcript); assert.match(mock.seen.at(-1).body.toString(), /saaras:v4/);
});
test('rejects bad input and other origins', async () => {
  assert.equal((await post('generate', { kind: 'toString' }))[0], 400);
  assert.equal((await post('generate', { kind: 'text', text: 'short' }))[0], 400);
  assert.equal((await post('speak', { text: 'hi', language: 'xx' }))[0], 400);
  assert.equal((await post('speak', { text: 'hi', language: 'en-IN' }, { Origin: 'https://evil.example' }))[0], 403);
  assert.equal((await post('generate', { kind: 'link', url: 'https://127.0.0.1/' }))[1].error.code, 'bad_url');
});
test('says so when there is no key', async () => {
  delete process.env.SARVAM_API_KEY;
  const [status, data] = await post('speak', { text: 'hi', language: 'en-IN' });
  process.env.SARVAM_API_KEY = 'test-key';
  assert.equal(status, 503); assert.equal(data.error.code, 'no_key');
});
test('private addresses are blocked', () => {
  for (const a of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1']) assert.ok(isPrivate(a), a);
  for (const a of ['8.8.8.8', '2606:4700::1111']) assert.ok(!isPrivate(a), a);
});
test('article text drops scripts and navigation', () => {
  const page = extract('<title>A &amp; B</title><nav>menu</nav><p>Hello&nbsp;there</p><script>bad()</script>');
  assert.equal(page.title, 'A & B'); assert.match(page.text, /Hello there/); assert.doesNotMatch(page.text, /menu|bad/);
});
test('broken model output is caught', () => { assert.throws(() => parseJson('{"a": 1'), /incomplete/); assert.equal(cleanQuiz([{ q: 'x', options: ['a', 'a', 'b', 'c'], answer: 0 }]).length, 0); });
test('every built-in piece is complete and has a source', () => {
  for (const p of [...SHELF, GO_FIRST]) { assert.match(p.source.url, /^https:/); assert.ok(p.bites.length >= 4); assert.equal(cleanQuiz(p.quiz).length, p.quiz.length); assert.doesNotMatch(JSON.stringify(p), /[\u2013\u2014]/); }
  assert.equal(GO_ROUTE.steps[0].piece, GO_FIRST.id);
});

const RSS = `<rss><channel><title>My &amp; Feed</title><link>https://a.example</link>
<item><title>First &#8217;story&#8217;</title><link>https://a.example/1</link><pubDate>Tue, 29 Dec 2026 05:05:00 +0000</pubDate><description><![CDATA[<p>Short summary [&#8230;]</p>]]></description><content:encoded><![CDATA[<figure>photo</figure><p>The full <b>story</b> text.</p>]]></content:encoded></item>
<item><title>Bad link</title><link>javascript:alert(1)</link><description>x</description></item></channel></rss>`;
test('reads a feed, prefers the full text and drops unsafe links', () => {
  const items = parseFeed(RSS, {});
  assert.equal(items.length, 1); assert.equal(items[0].source, 'My & Feed'); assert.equal(items[0].text, 'The full story text.'); assert.equal(items[0].summary, 'Short summary...'); assert.ok(items[0].date > 0);
});
test('news briefs keep the original link, and fall back to the publisher summary', async () => {
  const items = parseFeed(RSS, { name: 'A', tags: ['world'] });
  const [made] = await brief(items); assert.equal(made.title, 'Mock brief 1'); assert.equal(made.link, 'https://a.example/1'); assert.equal(made.ai, true);
  const key = process.env.SARVAM_API_KEY; delete process.env.SARVAM_API_KEY; const [plain] = await brief(items); process.env.SARVAM_API_KEY = key;
  assert.equal(plain.body, 'Short summary...'); assert.equal(plain.ai, false);
});
test('a private feed address is refused', async () => { const [status, data] = await post('news', { sources: [], feeds: ['https://127.0.0.1/feed'] }); assert.equal(status, 200); assert.equal(data.items.length, 0); assert.equal(data.failed.length, 1); });
