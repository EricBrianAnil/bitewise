import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { ApiError } from './sarvam.js';

export function isPrivate(address) {
  if (isIP(address) === 6) {
    const a = address.toLowerCase();
    if (a.startsWith('::ffff:') && a.includes('.')) return isPrivate(a.slice(7));
    return !/^[23]/.test(a); // only global unicast is allowed
  }
  const [a, b] = address.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
}

async function safeUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new ApiError(400, 'bad_url', 'That link is not valid.'); }
  if (url.protocol !== 'https:' || url.port || url.username) throw new ApiError(400, 'bad_url', 'Use a normal https link.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const found = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!found.length) throw new ApiError(400, 'bad_url', 'That site could not be found.');
  if (found.some((f) => isPrivate(f.address))) throw new ApiError(400, 'bad_url', 'That link is not a public page.');
  return url;
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', mdash: ', ', ndash: '-', hellip: '...' };
const codePoint = (n) => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '');
const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
  .replace(/&(\w+);/g, (m, n) => entities[n] ?? m);

export function extract(html) {
  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim());
  let main = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button)\b[\s\S]*?<\/\1>/gi, ' ');
  const article = main.match(/<article\b[\s\S]*<\/article>/i)?.[0] || main.match(/<main\b[\s\S]*<\/main>/i)?.[0];
  if (article && article.length > 1500) main = article;
  const text = decode(main.replace(/<\/(p|h\d|li|blockquote|div)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  return { title, text };
}

async function readCapped(res, cap) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > cap) break;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export const plain = (html) => decode(decode(String(html)).replace(/<(script|style|figure|iframe)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// Downloads a public page. Every redirect is checked again before it is followed.
export async function download(link, allowed) {
  let url = await safeUrl(link);
  for (let hop = 0; hop < 4; hop++) {
    let res;
    try {
      res = await fetch(url, {
        redirect: 'manual',
        headers: { 'User-Agent': 'BitewiseReader/0.2', Accept: 'text/html,application/rss+xml,application/xml,text/plain' },
        signal: AbortSignal.timeout(9000)
      });
    } catch { throw new ApiError(502, 'page_failed', 'That page did not load. Paste the text instead.'); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = await safeUrl(new URL(res.headers.get('location'), url).href);
      continue;
    }
    if (!res.ok) throw new ApiError(502, 'page_failed', 'That page refused to load. Paste the text instead.');
    const type = res.headers.get('content-type') || '';
    if (!allowed.test(type)) throw new ApiError(400, 'not_a_page', 'That link is not the kind of page expected here.');
    return { raw: await readCapped(res, 3_000_000), type, url: url.href };
  }
  throw new ApiError(502, 'page_failed', 'That link redirects too many times.');
}

export async function fetchArticle(link) {
  const { raw, type, url } = await download(link, /text\/(html|plain)|xhtml/);
  const page = type.includes('plain') ? { title: '', text: raw } : extract(raw);
  if (page.text.length < 400) throw new ApiError(422, 'too_short', 'There was not enough readable text on that page. Paste the text instead.');
  return { ...page, url };
}
