// Whole books: the book page, the reading page, the daily plan and highlights.
import { state, save, dayKey, pieceById, finished } from './store.js';
import { generate, speak } from './api.js';
import { book as drawBook, esc } from './iso.js';
import { readBook } from './import.js';
import { WPM, wordsIn, goalFor, finishDay, portionEnd, firstUnread, setSeen, runs, addDays, daysBetween } from './plan.js';

/* Full text lives in IndexedDB on this device. Progress and highlights live with the rest of the app state. */
let opened;
const db = () => (opened ||= new Promise((ok, no) => { const r = indexedDB.open('bitewise', 1); r.onupgradeneeded = () => r.result.createObjectStore('books', { keyPath: 'id' }); r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opened = null; loaded.clear(); }; ok(r.result); }; r.onerror = () => { opened = null; no(new Error('This browser is blocking storage, so books cannot be kept here.')); }; }));
const inStore = async (mode, run) => { const store = (await db()).transaction('books', mode).objectStore('books'); return new Promise((ok, no) => { const r = run(store); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error?.name === 'QuotaExceededError' ? new Error('There is no room left for this book on this device.') : new Error('The book could not be saved.')); }); };
const loaded = new Map();
async function fullText(id) { if (!loaded.has(id)) { const b = await inStore('readonly', (s) => s.get(id)); if (!b) return null; loaded.set(id, b.chapters); } return loaded.get(id); }

const metaOf = (id) => state.books.find((b) => b.id === id);
const pct = (b) => (b.total ? Math.min(100, Math.round((b.read / b.total) * 100)) : 0);
const mins = (words) => Math.max(1, Math.ceil(words / WPM));
const spell = (words) => { const n = mins(words); return `${n} minute${n === 1 ? '' : 's'}`; };
const nice = (day) => new Date(day + 'T12:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const bookPiece = (b) => ({ title: b.title, cover: b.cover, motif: b.motif, bites: Array(6) });
const bitesTaken = (b) => (b.read >= b.total ? 6 : Math.min(5, Math.floor((b.read / b.total) * 6)));
const pageLink = (b, c, p) => `#/page/${encodeURIComponent(b.id)}/${c}/${p}`;

function today(b, chapters) {
  const now = dayKey();
  if (b.day?.day !== now) b.day = { day: now, read: 0, goal: goalFor(b.plan, b.total - b.read, now), end: null };
  if (chapters && b.day.goal && !b.day.end) { b.day.end = portionEnd(chapters, b.seen, b.day.goal - b.day.read); save(); }
  return b.day;
}
export const todaysBook = () => state.books.find((b) => b.plan && b.read < b.total && today(b).read < today(b).goal);
export const todayLine = (b) => { const d = today(b); return b.read >= b.total ? 'Finished' : !b.plan ? `${pct(b)}% read` : d.read >= d.goal ? 'Done for today' : `${mins(d.goal - d.read)} min left today`; };

export const shelfOfBooks = () => `<header><div><h2>Your books</h2><p class="muted">A whole book, a few minutes a day.</p></div><label class="btn ${state.books.length ? 'quiet' : 'go'}">Add a book<input type="file" id="bookfile" accept=".epub,.pdf,.txt,application/epub+zip,application/pdf,text/plain" class="hide"></label></header><p id="booknote" role="status"></p>
  ${state.books.length ? `<div class="shelf">${state.books.map((b) => `<a class="spot" href="#/book/${encodeURIComponent(b.id)}">${drawBook(bookPiece(b), bitesTaken(b))}<h3>${esc(b.title)}</h3><p class="muted">${esc(b.by)}</p><p class="small muted">${todayLine(b)}</p></a>`).join('')}</div>` : `<p class="muted" style="max-width:38em">Add an EPUB, PDF or text file. It stays on this device. For free classics, try <a href="https://www.gutenberg.org/" target="_blank" rel="noopener">Project Gutenberg</a> or <a href="https://standardebooks.org/" target="_blank" rel="noopener">Standard Ebooks</a>.</p>`}`;

export async function addBook(file, note) {
  note('Opening the book');
  const made = await readBook(file, note);
  if (state.books.some((b) => b.title === made.title && b.by === made.by)) throw new Error(`"${made.title}" is already on your shelf.`);
  const id = 'k' + Date.now().toString(36), covers = ['cobalt', 'oxblood', 'pine', 'ochre', 'plum', 'clay', 'moss', 'ink'], motifs = ['wave', 'peaks', 'sun', 'curve', 'leaf'];
  await inStore('readwrite', (s) => s.put({ id, chapters: made.chapters }));
  navigator.storage?.persist?.().catch(() => {});
  loaded.set(id, made.chapters);
  const n = state.books.length;
  state.books.unshift({ id, title: made.title.slice(0, 160), by: made.by.slice(0, 120), lang: made.lang, cover: covers[n % covers.length], motif: motifs[n % motifs.length], total: made.chapters.reduce((s, c) => s + (c.skip ? 0 : c.words), 0), read: 0, chapters: made.chapters.map((c) => ({ title: c.title, words: c.words, n: c.paras.length, skip: c.skip })), seen: made.chapters.map((c) => '0'.repeat(c.paras.length)), pos: null, plan: { mode: 'minutes', minutes: 10 }, day: null });
  save();
  return id;
}
const missing = (main) => { main.innerHTML = '<div class="page"><h1>That book is not on this device</h1><p class="intro">Books stay in the browser where you added them.</p><a class="btn go" href="#/">Back to the shelf</a></div>'; };

/* Book page: today, plan, chapters, highlights */
export function bookPage(main, id, { toast, confirmSheet }) {
  const b = metaOf(id);
  if (!b) return missing(main);
  let tab = 'chapters', gone = false;
  const draw = (chapters) => {
    const d = today(b, chapters), left = b.total - b.read, start = b.pos || firstUnread(b.chapters, b.seen) || { c: 0, p: 0 }, now = dayKey();
    const marks = state.marks.filter((m) => m.book === id);
    const heading = !left ? 'You finished it' : !b.plan ? `${spell(left)} left in the book` : d.read >= d.goal ? 'Done for today' : `${spell(d.goal - d.read)} today`;
    const upto = d.end && d.read < d.goal ? `Up to the marker in ${b.chapters[d.end.c].title}.` : b.plan && left ? 'Come back tomorrow, or keep going.' : '';
    main.innerHTML = `<div class="page"><div class="bookhead"><div>${drawBook(bookPiece(b), bitesTaken(b))}</div><div><h1>${esc(b.title)}</h1><p class="muted">${esc(b.by)}</p>
        <div class="track" role="img" aria-label="${pct(b)}% read"><i style="width:${pct(b)}%"></i></div><p class="small muted">${pct(b)}% read, ${b.chapters.filter((c) => !c.skip).length} chapters</p>
        <h2>${heading}</h2><p class="muted">${esc(upto)}</p><p class="row" style="margin-top:24px"><a class="btn go" href="${pageLink(b, start.c, start.p)}">${b.read ? 'Continue reading' : 'Start reading'}</a></p></div></div>
      ${left ? `<section class="planner"><h2>Your plan</h2><div class="row"><div class="tabs" role="group" aria-label="Plan by">${[['minutes', 'Minutes a day'], ['date', 'Finish date'], ['none', 'No plan']].map(([k, l]) => `<button data-plan="${k}" aria-pressed="${(b.plan?.mode || 'none') === k}">${l}</button>`).join('')}</div>
        ${b.plan?.mode === 'minutes' ? `<div class="tabs" role="group" aria-label="Minutes">${[5, 10, 20, 30].map((m) => `<button data-min="${m}" aria-pressed="${b.plan.minutes === m}">${m}</button>`).join('')}</div>` : b.plan ? `<input class="field" type="date" aria-label="Finish by" min="${now}" value="${b.plan.finish}">` : ''}</div>
        <p class="muted">${!b.plan ? 'Read at your own pace. Nothing is due.' : b.plan.mode === 'minutes' ? `You would finish around ${nice(finishDay(b.plan, left, now))}.` : `That is about ${spell(goalFor(b.plan, left, now))} a day for ${daysBetween(now, finishDay(b.plan, left, now)) + 1} days. Miss one and the rest adjust.`}</p></section>` : ''}
      <div class="tabs" role="group" aria-label="Show" style="margin-bottom:24px"><button data-tab="chapters" aria-pressed="${tab === 'chapters'}">Chapters</button><button data-tab="marks" aria-pressed="${tab === 'marks'}">Highlights ${marks.length || ''}</button></div>
      ${tab === 'chapters' ? `<ol class="toc">${b.chapters.map((c, i) => { const n = (b.seen[i].match(/1/g) || []).length, piece = state.flags[`ch:${id}:${i}`] && pieceById(state.flags[`ch:${id}:${i}`]); return `<li class="${c.skip ? 'side' : ''}"><a href="${pageLink(b, i, 0)}"><b>${esc(c.title)}</b><span class="small muted">${mins(c.words)} min${n >= c.n ? ', read' : n ? `, ${Math.round((n / c.n) * 100)}% read` : ''}${d.end?.c === i && d.read < d.goal ? ', today ends here' : ''}</span></a>${c.skip ? '' : `<button class="more" data-bites="${i}">${piece ? (finished(piece) ? 'Bites, done' : 'Open bites') : 'Make bites'}</button>`}</li>`; }).join('')}</ol>` : marks.length ? `<div class="pins">${marks.map(quoteCard).join('')}</div>` : '<p class="muted">Select any line while reading to highlight it. It will show up here.</p>'}
      <p id="bookmsg"></p><p style="margin-top:64px"><button class="more" data-remove>Remove this book</button></p></div>`;
    main.querySelectorAll('[data-tab]').forEach((x) => { x.onclick = () => { tab = x.dataset.tab; draw(chapters); }; });
    const replan = (plan) => { b.plan = plan; const read = b.day?.day === now ? b.day.read : 0; b.day = { day: now, read, goal: goalFor(plan, left + read, now), end: null }; save(); draw(chapters); };
    main.querySelectorAll('[data-plan]').forEach((x) => { x.onclick = () => replan({ none: null, minutes: { mode: 'minutes', minutes: 10 }, date: { mode: 'date', finish: addDays(now, 29) } }[x.dataset.plan]); });
    main.querySelectorAll('[data-min]').forEach((x) => { x.onclick = () => replan({ mode: 'minutes', minutes: +x.dataset.min }); });
    const date = main.querySelector('input[type=date]'); if (date) date.onchange = () => { if (date.value && date.value >= now) replan({ mode: 'date', finish: date.value }); };
    main.querySelectorAll('[data-bites]').forEach((x) => { x.onclick = () => chapterBites(b, +x.dataset.bites, x, main.querySelector('#bookmsg'), () => gone); });
    main.querySelector('[data-remove]').onclick = () => confirmSheet(`Remove "${b.title}"?`, 'The book, your progress and your highlights in it will be deleted from this device. This cannot be undone.', 'Remove the book', async () => {
      await inStore('readwrite', (s) => s.delete(id)).catch(() => {}); loaded.delete(id);
      state.books = state.books.filter((x) => x.id !== id); state.marks = state.marks.filter((m) => m.book !== id); save(); location.hash = '#/'; toast('Book removed');
    });
  };
  draw(null);
  fullText(id).then((ch) => { if (gone) return; if (!ch) missing(main); else draw(ch); }, (err) => { if (!gone) main.querySelector('#bookmsg').innerHTML = `<span class="note bad">${esc(err.message)}</span>`; });
  return () => { gone = true; };
}

let adoptPiece;
export const useAdopt = (fn) => { adoptPiece = fn; };
async function chapterBites(b, c, button, note, isGone) {
  const key = `ch:${b.id}:${c}`, have = state.flags[key];
  if (have && pieceById(have)) { location.hash = '#/read/' + encodeURIComponent(have); return; }
  const before = button.innerHTML; button.disabled = true; button.innerHTML = 'Reading the chapter <span class="wait"><i></i><i></i><i></i></span>'; note.innerHTML = '';
  try {
    const chapters = await fullText(b.id);
    const { piece } = await generate('chapter', { title: b.title, by: b.by, chapter: b.chapters[c].title, paras: chapters[c].paras.map((p) => p.t) });
    const mine = adoptPiece({ ...piece, title: b.chapters[c].title, by: `${b.title}, ${b.by}` }, { hidden: true, book: b.id, chapter: c, cover: b.cover, motif: b.motif });
    state.flags[key] = mine.id; save();
    if (!isGone()) location.hash = '#/read/' + encodeURIComponent(mine.id);
  } catch (err) { if (!isGone()) note.innerHTML = `<span class="note bad" role="alert" style="display:block;margin:16px 0">${esc(err.message)}</span>`; } finally { button.disabled = false; button.innerHTML = before; }
}

export const quoteCard = (m) => { const b = metaOf(m.book); return b ? `<article class="pin paper quote"><p>${esc(m.text)}</p>${m.note ? `<p class="mynote">${esc(m.note)}</p>` : ''}<a class="small" href="${pageLink(b, m.c, m.p)}">${esc(b.title)}, ${esc(b.chapters[m.c].title)}</a></article>` : ''; };

/* Reading page */
const VOICES = { en: 'en-IN', hi: 'hi-IN', bn: 'bn-IN', gu: 'gu-IN', kn: 'kn-IN', ml: 'ml-IN', mr: 'mr-IN', or: 'od-IN', pa: 'pa-IN', ta: 'ta-IN', te: 'te-IN' };
const audio = new Audio();
export function readPage(main, id, cText, pText, { icon, toast, sheet }) {
  const b = metaOf(id), c = +cText, from = +pText || 0;
  if (!b || !b.chapters[c]) return missing(main);
  let gone = false, watch, run = 0, playing = false, at = from, onSelect, saveTimer;
  const ch = b.chapters[c], $ = (s) => main.querySelector(s);
  main.innerHTML = `<div class="readpage"><p class="muted" style="padding:40vh 0;text-align:center">Opening ${esc(ch.title)}</p></div>`;
  const marksIn = (p) => state.marks.filter((m) => m.book === id && m.c === c && m.p === p);
  const body = (text, p) => runs(text, marksIn(p)).map((r) => (r.mark ? `<mark data-m="${r.mark.id}" class="${r.mark.note ? 'noted' : ''}">${esc(r.text)}</mark>` : esc(r.text))).join('');

  fullText(id).then((chapters) => {
    if (gone) return;
    if (!chapters) return missing(main);
    const paras = chapters[c].paras, day = today(b, chapters);
    const next = b.chapters.findIndex((x, i) => i > c && !x.skip), prev = b.chapters.findLastIndex((x, i) => i < c && !x.skip);
    const tag = { h: 'h2', q: 'blockquote', p: 'p' };
    main.innerHTML = `<div class="readpage"><header class="readbar"><a class="btn" href="#/book/${encodeURIComponent(id)}" aria-label="Back to the book">${icon('back')}</a><button class="btn contents" aria-haspopup="dialog">${esc(ch.title)}</button><span class="small" id="left"></span></header>
      <article class="text" lang="${esc(b.lang)}"><h1>${esc(ch.title)}</h1>${paras.map((p, i) => (i === 0 && p.k === 'h' && ch.title.includes(p.t) ? `<span data-p="0"></span>` : `<${tag[p.k]} data-p="${i}">${body(p.t, i)}</${tag[p.k]}>`) + (day.end?.c === c && day.end.p === i && i < paras.length - 1 ? '<div class="dayend"><b>That is today\'s portion.</b><span>Stop here with a clear head, or keep going.</span></div>' : '')).join('')}
      <footer class="chapterend"><h2>End of the chapter</h2><p>Check it stuck before you move on.</p><div class="row"><button class="btn go" data-check>${state.flags[`ch:${id}:${c}`] ? 'Open bites and quiz' : 'Make bites and a quiz'}</button>${next > 0 ? `<a class="btn quiet" href="${pageLink(b, next, 0)}">Next: ${esc(b.chapters[next].title)}</a>` : `<a class="btn quiet" href="#/book/${encodeURIComponent(id)}">Back to the book</a>`}</div><p id="checkmsg"></p></footer></article></div>
      <div class="dock glass" id="readdock"><a class="btn ${prev < 0 ? 'off' : ''}" ${prev < 0 ? 'aria-disabled="true"' : `href="${pageLink(b, prev, 0)}"`} aria-label="Previous chapter">${icon('back')}</a><button class="btn go" data-listen>${icon('play')}Listen</button><a class="btn flip ${next < 0 ? 'off' : ''}" ${next < 0 ? 'aria-disabled="true"' : `href="${pageLink(b, next, 0)}"`} aria-label="Next chapter">${icon('back')}</a></div>
      <div class="dock glass" id="pickdock" hidden><button class="btn go" data-pick="mark">Highlight</button><button class="btn" data-pick="note">Add note</button><button class="btn" data-pick="pin">Pin quote</button></div>`;
    const el = (p) => $(`.text [data-p="${p}"]`);
    const left = () => { $('#left').textContent = !b.plan ? `${pct(b)}%` : b.day.read >= b.day.goal ? 'Today done' : `${mins(b.day.goal - b.day.read)} min left`; };
    const see = (p) => {
      if (b.seen[c][p] === '1') return;
      b.seen[c] = setSeen(b.seen[c], p);
      if (!ch.skip) { const w = wordsIn(paras[p].t), was = b.day.read < b.day.goal; b.read = Math.min(b.total, b.read + w); b.day.read += w; if (b.plan && was && b.day.read >= b.day.goal) toast('That is today done. Nice.'); }
      if (!state.log.some((l) => l.day === b.day.day && l.piece === 'book:' + id && l.bite === c)) state.log.push({ day: b.day.day, piece: 'book:' + id, bite: c });
      if (b.seen[c].indexOf('0') < 0) state.crumbs += 10;
      left(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 400);
    };
    left();
    if (from > 0) { const t = el(from); t?.scrollIntoView({ block: 'start' }); t?.classList.add('found'); }

    // A paragraph counts as read once it has been on screen long enough and has scrolled past, or the chapter has ended.
    const since = new Map();
    const enough = (p) => since.has(p) && performance.now() - since.get(p) > Math.max(350, Math.min(4000, wordsIn(paras[p].t) * 25));
    watch = new IntersectionObserver((list) => {
      for (const e of list) {
        const p = +e.target.dataset.p;
        if (e.isIntersecting) { if (!since.has(p)) since.set(p, performance.now()); } else { if (e.boundingClientRect.bottom < 120 && enough(p)) see(p); since.delete(p); }
      }
      const top = [...since.keys()].sort((x, y) => x - y)[0];
      if (top !== undefined) { at = top; b.pos = { c, p: top }; clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); }
    }, { rootMargin: '-72px 0px -40px 0px' });
    main.querySelectorAll('.text [data-p]').forEach((x) => watch.observe(x));
    const endWatch = new IntersectionObserver((list) => { if (list[0].isIntersecting) setTimeout(() => { if (!gone) for (const p of [...since.keys()]) if (enough(p)) see(p); }, 1200); });
    endWatch.observe($('.chapterend'));
    const stopEnd = watch.disconnect.bind(watch); watch.disconnect = () => { stopEnd(); endWatch.disconnect(); };

    /* Highlights */
    const repaint = (p) => { const x = el(p); if (x) x.innerHTML = body(paras[p].t, p); };
    let picked = [];
    const readSelection = () => {
      const s = getSelection(), out = [];
      if (s.rangeCount && !s.isCollapsed) {
        const r = s.getRangeAt(0);
        for (const x of main.querySelectorAll('.text [data-p]')) {
          if (!r.intersectsNode(x)) continue;
          const lead = document.createRange(); lead.selectNodeContents(x);
          const total = lead.toString().length; let a = 0, z = total;
          if (x.contains(r.startContainer)) { lead.setEnd(r.startContainer, r.startOffset); a = lead.toString().length; }
          if (x.contains(r.endContainer)) { lead.selectNodeContents(x); lead.setEnd(r.endContainer, r.endOffset); z = lead.toString().length; }
          const text = paras[+x.dataset.p].t.slice(a, z);
          if (text.trim()) out.push({ p: +x.dataset.p, start: a + (text.length - text.trimStart().length), end: z - (text.length - text.trimEnd().length), text: text.trim() });
        }
      }
      return out;
    };
    onSelect = () => { const now = readSelection(); if (!now.length && document.activeElement?.closest?.('#pickdock')) return; picked = now; $('#pickdock').hidden = !now.length; $('#readdock').hidden = Boolean(now.length); };
    document.addEventListener('selectionchange', onSelect);
    main.querySelectorAll('[data-pick]').forEach((x) => {
      x.onpointerdown = (e) => e.preventDefault(); // keep the selection
      x.onclick = () => {
        if (!picked.length) return;
        const made = picked.slice(0, 12).map((q, i) => ({ id: 'q' + Date.now().toString(36) + i, book: id, c, ...q, note: '', pinned: x.dataset.pick === 'pin', day: dayKey() }));
        // A new highlight swallows older ones it covers, and keeps their notes.
        for (const m of made) { const under = marksIn(m.p).filter((o) => o.start < m.end && o.end > m.start); if (under.length) { m.start = Math.min(m.start, ...under.map((o) => o.start)); m.end = Math.max(m.end, ...under.map((o) => o.end)); m.text = paras[m.p].t.slice(m.start, m.end); m.note = under.map((o) => o.note).filter(Boolean).join(' '); m.pinned ||= under.some((o) => o.pinned); state.marks = state.marks.filter((o) => !under.includes(o)); } }
        state.marks.unshift(...made); save(); getSelection().removeAllRanges(); made.forEach((m) => repaint(m.p)); $('#pickdock').hidden = true; $('#readdock').hidden = false;
        if (x.dataset.pick === 'note') edit(made[0]); else toast(x.dataset.pick === 'pin' ? 'Quote pinned' : 'Highlighted');
      };
    });
    function edit(m) {
      sheet.onclose = null;
      sheet.innerHTML = `<form class="stack"><h2>Your highlight</h2><blockquote class="note">${esc(m.text)}</blockquote><label class="stack" style="gap:8px">Note<textarea class="field" style="min-height:96px" maxlength="1000">${esc(m.note)}</textarea></label><label class="tick"><input type="checkbox" ${m.pinned ? 'checked' : ''}>Show in Pins</label><div class="row"><button class="btn go">Save</button><button type="button" class="btn quiet" data-drop>Remove highlight</button></div></form>`;
      sheet.querySelector('form').onsubmit = (e) => { e.preventDefault(); m.note = sheet.querySelector('textarea').value.trim(); m.pinned = sheet.querySelector('input').checked; save(); sheet.close(); repaint(m.p); toast('Saved'); };
      sheet.querySelector('[data-drop]').onclick = () => { state.marks = state.marks.filter((o) => o.id !== m.id); save(); sheet.close(); repaint(m.p); };
      sheet.showModal();
    }
    $('.text').onclick = (e) => { const k = e.target.closest('mark'); if (k && getSelection().isCollapsed) { const m = state.marks.find((o) => o.id === k.dataset.m); if (m) edit(m); } };

    /* Contents, chapter check, listening */
    $('.contents').onclick = () => {
      sheet.onclose = null;
      sheet.innerHTML = `<div class="stack"><div class="head"><h2>Contents</h2><button class="close" data-act="closesheet" aria-label="Close">${icon('close')}</button></div><ol class="toc">${b.chapters.map((x, i) => `<li class="${x.skip ? 'side' : ''}"><a href="${pageLink(b, i, 0)}" ${i === c ? 'aria-current="true"' : ''}><b>${esc(x.title)}</b><span class="small muted">${mins(x.words)} min</span></a></li>`).join('')}</ol></div>`;
      sheet.querySelectorAll('a').forEach((a) => { a.onclick = () => sheet.close(); });
      sheet.showModal(); sheet.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
    };
    $('[data-check]').onclick = (e) => chapterBites(b, c, e.currentTarget, $('#checkmsg'), () => gone);
    const label = (on, wait) => { playing = on; $('[data-listen]').innerHTML = wait ? 'Getting voice <span class="wait"><i></i><i></i><i></i></span>' : on ? icon('pause') + 'Pause' : icon('play') + 'Listen'; };
    const lang = VOICES[b.lang] || 'en-IN';
    const pieces = (t) => { const out = []; let rest = t; while (rest.length > 1500) { let cut = Math.max(rest.lastIndexOf('. ', 1500), rest.lastIndexOf('\u0964', 1500)) + 1; if (cut < 200) cut = rest.lastIndexOf(' ', 1500); if (cut < 1) cut = 1500; out.push(rest.slice(0, cut)); rest = rest.slice(cut).trim(); } if (rest) out.push(rest); return out; };
    const quiet = () => { run++; audio.pause(); audio.onended = null; main.querySelectorAll('.saying').forEach((x) => x.classList.remove('saying')); label(false); };
    async function listen(p) {
      const mine = ++run;
      label(true, true);
      for (let i = p; i < paras.length; i++) {
        const bits = pieces(paras[i].t);
        for (let k = 0; k < bits.length; k++) {
          let url;
          try { url = await speak(bits[k], lang, state.speaker, state.pace); } catch (err) { if (mine === run && !gone) { quiet(); toast(err.message); } return; }
          if (mine !== run || gone) return;
          const after = bits[k + 1] || (paras[i + 1] && pieces(paras[i + 1].t)[0]); if (after) speak(after, lang, state.speaker, state.pace).catch(() => {});
          main.querySelectorAll('.saying').forEach((x) => x.classList.remove('saying')); const x = el(i); x?.classList.add('saying'); if (k === 0) x?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          audio.src = url;
          const ended = new Promise((ok) => { audio.onended = ok; });
          try { await audio.play(); } catch { if (mine === run) { quiet(); toast('Tap Listen once more to start the audio.'); } return; }
          label(true); await ended; if (mine !== run || gone) return;
        }
        see(i);
      }
      quiet();
    }
    $('[data-listen]').onclick = () => (playing ? quiet() : listen(at));
    leaveBits = quiet;
  }, (err) => { if (!gone) main.innerHTML = `<div class="page"><h1>The book did not open</h1><p class="intro">${esc(err.message)}</p><a class="btn go" href="#/">Back to the shelf</a></div>`; });
  let leaveBits = () => {};
  return () => { gone = true; leaveBits(); watch?.disconnect(); if (onSelect) document.removeEventListener('selectionchange', onSelect); clearTimeout(saveTimer); save(); };
}
