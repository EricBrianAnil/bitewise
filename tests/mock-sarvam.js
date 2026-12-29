// Stands in for Sarvam in tests. Response shapes follow docs.sarvam.ai as of 29 Dec 2026.
import { createServer } from 'node:http';
const q = (n) => ({ q: `Mock question ${n}?`, options: ['Alpha answer', 'Beta answer', 'Gamma answer', 'Delta answer'], answer: n % 4, why: 'Because the mock says so.' });
const replies = {
  piece: { title: 'How the Monsoon Works', by: 'Bitewise', kind: 'text', tags: ['weather', 'india', 'science'], bites: [1, 2, 3, 4, 5].map((n) => ({ title: `Mock idea ${n}`, body: 'Land heats faster than sea \u2014 so air rises over it and wet wind moves in to take its place. '.repeat(3), deeper: 'A mock example that goes a little further than the bite itself.' })), quiz: [1, 2, 3, 4].map(q) },
  route: { title: 'Rust', summary: 'Write safe systems code.', steps: ['Setup', 'Ownership', 'Borrowing', 'Enums', 'Traits', 'Errors', 'Async'].map((title) => ({ title, why: 'It unlocks the next step.', concepts: ['one', 'two', 'three'] })) },
  quiz: { quiz: [1, 2, 3].map(q) },
  grade: { score: 2, got: 'You explained the main idea.', missed: 'You left out why it matters.', nudge: 'What would change your mind?' },
  news: { briefs: [1, 2, 3].map((n) => ({ n, title: `Mock brief ${n}`, body: 'A short neutral brief that says what the story reports and who reports it, with enough words to pass.' })) },
  finds: { finds: [{ title: 'Walden', by: 'Henry David Thoreau', kind: 'book', why: 'It shares the interest in a deliberate life.', tags: ['nature'] }] }
};
export function startMock({ port = 0, refuseSchema = false, stubs = 0 } = {}) {
  const seen = [];
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks), isJson = (req.headers['content-type'] || '').includes('json'), body = isJson ? JSON.parse(raw) : raw;
    seen.push({ path: req.url, body, key: req.headers['api-subscription-key'] });
    replies.chapter ||= { ...replies.piece, bites: replies.piece.bites.map((b, i) => ({ ...b, from: i === 4 ? 9999 : i * 2 })) };
    const send = (code, data) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
    if (req.url === '/v2/chat/completions') {
      if (refuseSchema && body.response_format) return send(400, { error: { code: 'invalid_request_error', message: 'response_format' } });
      const text = body.messages.map((m) => m.content).join(' ');
      const name = ['learning route for', 'fresh questions', 'Score 0', 'A reader liked', 'Write one brief', 'Turn this chapter'].reduce((n, t, i) => (text.includes(t) ? ['route', 'quiz', 'grade', 'finds', 'news', 'chapter'][i] : n), 'piece');
      if (stubs-- > 0) return send(200, { choices: [{ finish_reason: 'stop', message: { content: '{"title":"Bite 1","by":"Bitewise","kind":"text","tags":[],"bites":[{"title":"Bite 1","body":"text","deeper":"text"}],"quiz":[]}' } }] });
      return send(200, { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '```json\n' + JSON.stringify(replies[name]) + '\n```' } }] });
    }
    if (req.url === '/text-to-speech') { const rate = 8000, n = rate * 1, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44); return send(200, { request_id: null, audios: [b.toString('base64')] }); }
    if (req.url === '/translate') return send(200, { translated_text: 'अनुवाद: ' + body.input, source_language_code: 'en-IN' });
    if (req.url === '/speech-to-text') return send(200, { transcript: 'The event is not the same as my opinion of it.', language_code: 'en-IN' });
    send(404, { error: { code: 'not_found', message: req.url } });
  });
  return new Promise((done) => server.listen(port, () => done({ server, seen, url: `http://localhost:${server.address().port}` })));
}
