import { chatJson, ApiError } from './_lib/sarvam.js';
import { handler, body, text } from './_lib/http.js';
import { fetchArticle } from './_lib/article.js';
import { prompts, schemas, accept, clean } from './_lib/prompts.js';

const ask = (prompt, name, maxTokens) => chatJson({ ...prompt, name, schema: schemas[name], accept: accept[name], maxTokens });
const strings = (value, max) => (Array.isArray(value) ? value : []).filter((v) => typeof v === 'string').map((v) => v.slice(0, 120)).slice(0, max);

async function piece(prompt, source) {
  return { piece: { ...(await ask(prompt, 'piece', 7000)), source } };
}

const kinds = {
  async text(input) {
    const source = text(input.text, 14000, 'The text');
    if (source.length < 300) throw new ApiError(400, 'too_short', 'Paste at least a few paragraphs so there is something to work from.');
    return piece(prompts.pieceFrom({ text: source }), { type: 'pasted' });
  },
  async link(input) {
    const page = await fetchArticle(text(input.url, 2000, 'The link'));
    return piece(prompts.pieceFrom({ title: page.title, text: page.text.slice(0, 14000) }), { type: 'link', url: page.url });
  },
  async topic(input) {
    const context = typeof input.context === 'string' ? input.context.slice(0, 120) : '';
    return piece(prompts.pieceAbout(text(input.topic, 200, 'The topic'), context), { type: 'ai' });
  },
  async chapter(input) {
    const paras = (Array.isArray(input.paras) ? input.paras : []).filter((p) => typeof p === 'string').slice(0, 1500);
    let room = 60000;
    const kept = [];
    for (const p of paras) { if (p.length > room) break; kept.push(p); room -= p.length; }
    if (kept.join(' ').length < 300) throw new ApiError(400, 'too_short', 'That chapter is too short to cut into bites.');
    const book = { title: text(input.title, 160, 'The title'), by: text(input.by, 120, 'The author'), chapter: text(input.chapter, 140, 'The chapter'), paras: kept };
    const made = await chatJson({ ...prompts.chapter(book), name: 'chapter', schema: schemas.chapter, accept: accept.chapter(kept.length), maxTokens: 7000 });
    return { piece: { ...made, source: { type: 'book' } } };
  },
  async route(input) {
    const level = input.level === 'some' ? 'comfortable with the basics of nearby subjects' : 'a complete beginner';
    const made = await ask(prompts.route(text(input.topic, 120, 'The topic'), level), 'route', 4000);
    return { route: { ...made, title: made.title || clean(input.topic, 60) } };
  },
  async quiz(input) {
    const bites = (Array.isArray(input.bites) ? input.bites : []).slice(0, 14)
      .map((b) => ({ piece: String(b?.piece || '').slice(0, 110), title: String(b?.title || '').slice(0, 90), body: String(b?.body || '').slice(0, 950) }))
      .filter((b) => b.body);
    if (!bites.length) throw new ApiError(400, 'bad_request', 'Read a few bites first.');
    return { quiz: await ask(prompts.quiz(bites), 'quiz', 4000) };
  },
  async grade(input) {
    const idea = { title: text(input.idea?.title, 90, 'The idea'), body: text(input.idea?.body, 950, 'The idea') };
    return ask(prompts.grade(idea, text(input.answer, 2000, 'Your answer')), 'grade', 2500);
  },
  async finds(input) {
    const taste = { liked: strings(input.liked, 12), disliked: strings(input.disliked, 8), read: strings(input.read, 40), tags: strings(input.tags, 8) };
    const finds = await ask(prompts.finds(taste), 'finds', 3000);
    return { finds: await Promise.all(finds.map(verify)) };
  }
};

// A model can invent a book. Look each one up and pass along the catalogue link when there is a match.
async function verify(find) {
  try {
    const query = new URLSearchParams({ title: find.title, author: find.by, limit: '1', fields: 'key,title' });
    const res = await fetch('https://openlibrary.org/search.json?' + query, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'BitewiseReader/0.1' } });
    const match = res.ok ? (await res.json()).docs?.[0] : null;
    return { ...find, catalogue: match?.key ? 'https://openlibrary.org' + match.key : null };
  } catch {
    return { ...find, catalogue: null };
  }
}

export const POST = handler(12, async (request) => {
  const input = await body(request);
  if (!Object.hasOwn(kinds, input.kind)) throw new ApiError(400, 'bad_request', 'Unknown request.');
  return kinds[input.kind](input);
});
