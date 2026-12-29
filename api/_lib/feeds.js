import { download, plain } from './article.js';
import { chatJson } from './sarvam.js';
import { prompts, schemas, accept } from './prompts.js';

// Both allow reuse: Global Voices is Creative Commons Attribution, NASA is a US government feed.
// Add a source here only after checking that its terms allow summaries.
export const SOURCES = {
  world: { name: 'Global Voices', url: 'https://globalvoices.org/feed/', tags: ['world', 'culture'] },
  space: { name: 'NASA', url: 'https://www.nasa.gov/feed/', tags: ['space', 'science'] }
};

const inner = (xml, tag) => {
  const found = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return found ? found[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
};

export function parseFeed(xml, source) {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  return items.map((item) => {
    const link = plain(inner(item, 'link'));
    const summary = plain(inner(item, 'description')).replace(/\s*\[(…|\.\.\.)\]\s*$/, '...');
    return {
      title: plain(inner(item, 'title')), link, date: new Date(inner(item, 'pubDate')).getTime() || 0,
      summary, text: (plain(inner(item, 'content:encoded')) || summary).slice(0, 1800),
      source: source.name || plain(inner(xml, 'title')).slice(0, 60), tags: source.tags || ['reading']
    };
  }).filter((i) => i.title && /^https:\/\//.test(i.link) && i.text).slice(0, 4);
}

const cache = new Map();
const HALF_HOUR = 30 * 60 * 1000;

// Rewrites each story as a short brief. If the model fails, the publisher's own summary is shown instead.
export async function brief(items) {
  const written = await chatJson({ ...prompts.news(items), name: 'news', schema: schemas.news, accept: accept.news, maxTokens: 4000 }).catch(() => []);
  return items.map((item, i) => {
    const mine = written.find((w) => w.n === i + 1);
    return { title: mine?.title || item.title, body: mine?.body || item.summary.slice(0, 400), link: item.link, source: item.source, date: item.date, tags: item.tags, ai: Boolean(mine) };
  }).filter((b) => b.body);
}

async function one(source) {
  const kept = cache.get(source.url);
  if (kept && Date.now() - kept.at < HALF_HOUR) return kept.briefs;
  const page = await download(source.url, /xml|rss|atom/);
  const briefs = await brief(parseFeed(page.raw, source));
  if (cache.size > 200) cache.clear();
  if (briefs.length) cache.set(source.url, { at: Date.now(), briefs });
  return briefs;
}

export async function news(ids, links) {
  const wanted = [...ids.filter((id) => Object.hasOwn(SOURCES, id)).map((id) => SOURCES[id]), ...links.map((url) => ({ url }))];
  const results = await Promise.allSettled(wanted.map(one));
  return {
    items: results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).sort((a, b) => b.date - a.date),
    failed: wanted.filter((_, i) => results[i].status === 'rejected' || !results[i].value.length).map((w) => w.name || w.url)
  };
}
