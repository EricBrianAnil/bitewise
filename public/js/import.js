// Turns an EPUB, PDF or text file into chapters of paragraphs. Everything happens in the browser.
import { tidy, SIDE } from './plan.js';

const fail = (message) => { throw new Error(message); };
const squash = (s) => s.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();

export async function readBook(file, onStep = () => {}) {
  if (file.size > 80_000_000) fail('That file is over 80 MB. Try a smaller copy.');
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const magic = String.fromCharCode(...head);
  let book;
  if (magic.startsWith('PK')) book = await epub(file);
  else if (magic.startsWith('%PDF')) book = await pdf(file, onStep);
  else if (/\.txt$/i.test(file.name) || file.type === 'text/plain') book = plainText(await file.text());
  else fail('Bitewise reads EPUB, PDF and plain text files.');
  const chapters = tidy(book.chapters);
  if (!chapters.some((c) => !c.skip)) fail('No readable text was found in that file.');
  return { title: squash(book.title || '') || file.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' '), by: squash(book.by || '') || 'Unknown author', lang: book.lang || 'en', chapters };
}

/* EPUB: a zip of web pages with a table of contents */
async function unzip(file) {
  const buf = await file.arrayBuffer(), view = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) fail('That EPUB is damaged. Download it again.');
  const names = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0 && at + 46 <= buf.byteLength; i--) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const nameLength = view.getUint16(at + 28, true);
    names.set(new TextDecoder().decode(new Uint8Array(buf, at + 46, nameLength)), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), full: view.getUint32(at + 24, true), start: view.getUint32(at + 42, true) });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return {
    names,
    async text(name) {
      const e = names.get(name) || names.get(decodeURIComponent(name));
      if (!e) return null;
      if (e.full > 30_000_000) fail('A chapter in that EPUB is too large to open.');
      const from = e.start + 30 + view.getUint16(e.start + 26, true) + view.getUint16(e.start + 28, true);
      const raw = new Blob([new Uint8Array(buf, from, e.size)]);
      if (e.method === 0) return raw.text();
      if (e.method !== 8) fail('That EPUB uses a compression Bitewise cannot read.');
      return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
  };
}
const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const page = (s) => new DOMParser().parseFromString(s.replace(/<(title|script|style|a|div|span|p)([^>]*)\/>/gi, '<$1$2></$1>'), 'text/html');
const all = (root, name) => [...root.getElementsByTagNameNS('*', name)];
const resolve = (base, href) => { const parts = []; for (const s of (base.split('/').slice(0, -1).join('/') + '/' + href).split('/')) { if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s); } return parts.join('/'); };

const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'TABLE', 'TBODY', 'TR', 'TD', 'TH', 'PRE', 'DL', 'DT', 'DD', 'FIGURE', 'FIGCAPTION', 'HR', 'BODY', 'MAIN', 'HEADER', 'FOOTER', 'ASIDE', 'CENTER']);
const IGNORE = new Set(['SCRIPT', 'STYLE', 'SVG', 'IMG', 'NAV', 'HEAD', 'AUDIO', 'VIDEO']);
function blocks(root, out, ids) {
  let line = '';
  const flush = (kind) => { const t = squash(line); line = ''; if (t) out.push({ t, k: kind }); };
  const walk = (node, kind) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { line += n.data; continue; }
      if (n.nodeType !== 1 || IGNORE.has(n.nodeName.toUpperCase())) continue;
      const tag = n.nodeName.toUpperCase();
      if (BLOCK.has(tag)) {
        flush(kind);
        if (n.id) ids.set(n.id, out.length);
        const inner = /^H[1-6]$/.test(tag) ? 'h' : tag === 'BLOCKQUOTE' ? 'q' : kind;
        walk(n, inner); flush(inner);
      } else {
        const name = n.id || (tag === 'A' && n.getAttribute('name')); if (name) ids.set(name, out.length);
        if (tag === 'BR') line += ' '; else walk(n, kind);
      }
    }
  };
  walk(root, 'p'); flush('p');
}

async function epub(file) {
  const zip = await unzip(file);
  const container = await zip.text('META-INF/container.xml');
  if (!container) fail('That file is a zip, but not an EPUB.');
  const locked = await zip.text('META-INF/encryption.xml');
  if (locked && [...locked.matchAll(/EncryptionMethod[^>]*Algorithm="([^"]+)"/g)].some(([, a]) => !/idpf\.org\/2008\/embedding|adobe\.com\/pdf\/enc#RC/i.test(a))) fail('That book is copy protected, so Bitewise cannot open it.');
  const opfPath = all(xml(container), 'rootfile')[0]?.getAttribute('full-path');
  const opf = xml((opfPath && (await zip.text(opfPath))) || fail('That EPUB is missing its contents file.'));
  const items = new Map(all(opf, 'item').map((i) => [i.getAttribute('id'), { path: resolve(opfPath, decodeURIComponent(i.getAttribute('href') || '')), type: i.getAttribute('media-type'), props: i.getAttribute('properties') || '' }]));
  const spine = all(opf, 'itemref').map((r) => items.get(r.getAttribute('idref'))).filter((i) => i && /html/.test(i.type || ''));

  const flow = [], startOf = new Map();
  for (const doc of spine) {
    const src = await zip.text(doc.path);
    if (src === null) continue;
    const ids = new Map(), local = [];
    blocks(page(src).body, local, ids);
    startOf.set(doc.path, flow.length);
    for (const [id, i] of ids) startOf.set(doc.path + '#' + id, flow.length + i);
    flow.push(...local);
  }

  // Table of contents: the newer nav page first, then the older ncx file.
  let entries = [];
  const nav = [...items.values()].find((i) => i.props.split(' ').includes('nav'));
  if (nav) {
    const doc = page((await zip.text(nav.path)) || '');
    const list = [...doc.querySelectorAll('nav')].find((n) => /toc/.test(n.getAttribute('epub:type') || n.getAttribute('role') || '')) || doc.querySelector('nav');
    entries = [...(list?.querySelectorAll('a[href]') || [])].map((a) => ({ title: squash(a.textContent), at: resolve(nav.path, decodeURIComponent(a.getAttribute('href'))) }));
  }
  if (!entries.length) {
    const ncx = [...items.values()].find((i) => /ncx/.test(i.type || ''));
    if (ncx) entries = all(xml((await zip.text(ncx.path)) || '<x/>'), 'navPoint').map((n) => ({ title: squash(all(n, 'text')[0]?.textContent || ''), at: resolve(ncx.path, decodeURIComponent(all(n, 'content')[0]?.getAttribute('src') || '')) }));
  }
  let cuts = entries.map((e) => ({ title: e.title, i: startOf.get(e.at) ?? startOf.get(e.at.split('#')[0]) })).filter((e) => e.i !== undefined && e.title).sort((a, b) => a.i - b.i);
  if (cuts.length < 2) cuts = spine.map((d) => startOf.get(d.path)).filter((i) => i !== undefined && i < flow.length).map((i) => ({ i, title: flow.slice(i, i + 3).find((b) => b.k === 'h')?.t || flow[i].t.slice(0, 60) }));
  // Entries that point at the same place, or a part title right before its chapter, become one.
  const joined = [];
  for (const c of cuts) {
    const last = joined.at(-1);
    if (last && c.i - last.i <= 1) { if (SIDE.test(last.title)) last.title = c.title; else if (c.title !== last.title) last.title = `${last.title}: ${c.title}`.slice(0, 120); } else joined.push({ ...c });
  }
  if (joined.length && joined[0].i > 0) joined.unshift({ title: 'Opening pages', i: 0 });
  const meta = (name) => all(opf, name)[0]?.textContent || '';
  return { title: meta('title'), by: all(opf, 'creator').map((c) => c.textContent.trim()).slice(0, 2).join(' and '), lang: meta('language').slice(0, 2).toLowerCase(), chapters: joined.map((c, n) => ({ title: c.title, paras: flow.slice(c.i, joined[n + 1]?.i ?? flow.length) })) };
}

/* Plain text, such as a Project Gutenberg .txt file */
const HEADING = /^(chapter|book|part|section|letter|act|canto|adhyaya)\s+([\divxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b.{0,80}$/i;
function byHeadings(paras) {
  const chapters = [{ title: 'Opening pages', paras: [] }];
  for (const p of paras) {
    if (p.t.length < 100 && HEADING.test(p.t)) chapters.push({ title: p.t, paras: [{ ...p, k: 'h' }] });
    else chapters.at(-1).paras.push(p);
  }
  return chapters;
}
function plainText(raw) {
  const text = raw.replace(/\r/g, '').replace(/^[\s\S]*?\*\*\* ?START OF.*?\*\*\*/, '').replace(/\*\*\* ?END OF[\s\S]*$/, '');
  const paras = text.split(/\n\s*\n/).map((t) => ({ t: squash(t), k: 'p' })).filter((p) => p.t);
  const found = byHeadings(paras);
  // A contents list repeats every heading with nothing under it. Those empty chapters go.
  const real = found.filter((c, i) => i === 0 || c.paras.length > 1);
  if (real.length > 2) return { title: raw.match(/^Title:\s*(.+)$/m)?.[1], by: raw.match(/^Author:\s*(.+)$/m)?.[1], chapters: real };
  const chapters = [];
  for (let i = 0; i < paras.length; i += 40) chapters.push({ title: `Part ${chapters.length + 1}`, paras: paras.slice(i, i + 40) });
  return { title: raw.match(/^Title:\s*(.+)$/m)?.[1], by: raw.match(/^Author:\s*(.+)$/m)?.[1], chapters };
}

/* PDF: positioned text with no idea of paragraphs, so they are rebuilt from line spacing */
async function pdf(file, onStep) {
  const lib = await import('/vendor/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  let doc;
  try { doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise; } catch (err) { fail(err.name === 'PasswordException' ? 'That PDF is locked with a password, so Bitewise cannot open it.' : 'That PDF is damaged. Download it again.'); }
  if (doc.numPages > 2000) fail('That PDF has over 2,000 pages. Try one volume at a time.');
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    if (n % 10 === 1) onStep(`Reading page ${n} of ${doc.numPages}`);
    const pg = await doc.getPage(n), lines = [];
    for (const it of (await pg.getTextContent()).items) {
      if (!it.str && !it.hasEOL) continue;
      const y = it.transform[5], x = it.transform[4], size = Math.hypot(it.transform[2], it.transform[3]) || it.height, last = lines.at(-1);
      if (last && Math.abs(last.y - y) < size * 0.5 && !last.ended) { last.t += it.str; last.right = x + it.width; } else if (it.str.trim()) lines.push({ t: it.str, x, y, size, right: x + it.width });
      if (it.hasEOL && lines.length) lines.at(-1).ended = true;
    }
    pages.push(lines.filter((l) => l.t.trim())); pg.cleanup();
  }
  const letters = pages.reduce((n, p) => n + p.reduce((m, l) => m + l.t.length, 0), 0);
  if (letters / doc.numPages < 60) fail('That PDF looks like scanned pictures of pages, so there is no text to read yet.');

  // Running headers and footers: the same edge line on many pages, ignoring page numbers.
  const key = (l) => squash(l.t).replace(/\d+/g, '#').toLowerCase(), counts = new Map();
  for (const p of pages) for (const l of new Set([p[0], p[1], p.at(-1)].filter(Boolean).map(key))) counts.set(l, (counts.get(l) || 0) + 1);
  const edge = (l) => l.size <= normal * 1.15 && (/^[\s\divxlc.|-]{1,8}$/i.test(l.t) || counts.get(key(l)) >= Math.max(3, pages.length * 0.2));
  const sizes = new Map(); for (const p of pages) for (const l of p) { const s = Math.round(l.size * 2) / 2; sizes.set(s, (sizes.get(s) || 0) + l.t.length); }
  const normal = [...sizes].sort((a, b) => b[1] - a[1])[0][0];

  const flow = [], pageStart = [];
  let para = null;
  const close = () => { if (para) flow.push({ t: squash(para.t), k: para.k }); para = null; };
  for (const p of pages) {
    const body = p.filter((l, i) => !((i < 2 || i === p.length - 1) && edge(l)));
    const width = Math.max(0, ...body.map((l) => l.right)), left = Math.min(...body.map((l) => l.x));
    let before = null;
    pageStart.push(flow.length + (para ? 1 : 0));
    for (const l of body) {
      const big = l.size > normal * 1.15 && l.t.length < 120;
      const gap = before ? before.y - l.y : 0;
      const fresh = !para || big !== (para.k === 'h') || (before && (gap > l.size * 1.75 || gap < -l.size || l.x > left + l.size * 0.8 && before.x <= left + 2 || (/[.!?:"\u201d]$/.test(para.t.trim()) && before.right < width - l.size * 4)));
      if (fresh) { close(); para = { t: l.t, k: big ? 'h' : 'p' }; } else para.t = /[a-z]-$/.test(para.t) ? para.t.slice(0, -1) + l.t.trimStart() : para.t + ' ' + l.t;
      before = l;
    }
    if (para && (para.k === 'h' || /[.!?"\u201d]$/.test(para.t.trim()))) close();
  }
  close();

  let chapters = [];
  const marks = [];
  for (const o of (await doc.getOutline().catch(() => null)) || []) {
    try { const dest = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest; const i = pageStart[await doc.getPageIndex(dest[0])]; const from = flow.findIndex((b, n) => n >= i - 1 && n < i + 40 && squash(b.t).toLowerCase().includes(squash(o.title).toLowerCase())); marks.push({ title: squash(o.title), i: from >= 0 ? from : i }); } catch { /* an outline entry with no page */ }
  }
  marks.sort((a, b) => a.i - b.i);
  if (marks.length > 1) { if (marks[0].i > 0) marks.unshift({ title: 'Opening pages', i: 0 }); chapters = marks.map((m, n) => ({ title: m.title, paras: flow.slice(m.i, marks[n + 1]?.i ?? flow.length) })); }
  if (chapters.length < 2) chapters = byHeadings(flow).filter((c, i) => i === 0 || c.paras.length > 1);
  if (chapters.length < 3 && doc.numPages > 12) { chapters = []; for (let i = 0; i < pages.length; i += 10) chapters.push({ title: `Pages ${i + 1} to ${Math.min(i + 10, pages.length)}`, paras: flow.slice(pageStart[i], pageStart[i + 10] ?? flow.length) }); }
  const info = (await doc.getMetadata().catch(() => null))?.info || {};
  return { title: info.Title, by: info.Author, chapters };
}
