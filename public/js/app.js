import { state, save, reset, pieceById, onShelf, routes, eaten, finished, markRead, readSince, streak, week, togglePin, isPinned, addMissed, clearMissed, dueMissed, dayKey, recommend, tasteForAi, stepDone, routeDone, badges } from './store.js';
import { generate, transcribe, translate, speak, health, LANGUAGES } from './api.js';
import { shelfOfBooks, addBook, bookPage, readPage, quoteCard, todaysBook, todayLine, useAdopt } from './books.js';
import { mountFeed, topicChips, NEWS } from './feed.js';
import { book, scene, slab, seal, esc } from './iso.js';

const $ = (sel, root = document) => root.querySelector(sel);
const main = $('#main'), sheet = $('#sheet');
let live = null;           // does the server have a Sarvam key?
let filter = 'all', makeMode = 'link', leave = () => {};
const KIND = { book: 'Book', text: 'Text', research: 'Research' };
const dots = '<span class="wait" aria-hidden="true"><i></i><i></i><i></i></span>';
const paths = {
  feed: '<path d="M7 4h10v13H7zM4 7v10M20 7v10M9 21h6"/>', heart: '<path d="M12 20C5 15 3 12 3 8.500a4.500 4.500 0 0 1 9-1.500 4.500 4.500 0 0 1 9 1.500c0 3.500-2 6.500-9 11.500z"/>',
  read: '<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14"/>', route: '<path d="M6 19a2 2 0 1 0 0-.1M18 5a2 2 0 1 0 0 .1M8 19h7a4 4 0 0 0 0-8H9a3 3 0 0 1 0-6h7"/>',
  quiz: '<path d="M5 7l11-3 3 13-11 3zM10 10l5-1M11 14l3-1"/>', pin: '<path d="M7 4h10v16l-5-4-5 4z"/>', you: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1-4 5-5 8-5s7 1 8 5"/>',
  play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>', mic: '<path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4"/>', stop: '<path d="M7 7h10v10H7z" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>'
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
const meter = (n, of) => `<span class="meter" role="img" aria-label="${n} of ${of} read">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3200);
}
function busy(button, label) {
  const before = button.innerHTML;
  button.disabled = true; button.innerHTML = `${esc(label)} ${dots}`;
  return () => { button.disabled = false; button.innerHTML = before; };
}

/* Navigation, with the book as the shared element between shelf and reader */
let sharedId = null;
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
function transition(update) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { update(); return; }
  const from = sharedId && $(`.spot[data-id="${CSS.escape(sharedId)}"] .book`);
  if (from) from.style.viewTransitionName = 'book';
  const move = document.startViewTransition(() => {
    update();
    const to = sharedId && !$('.reader') && $(`.spot[data-id="${CSS.escape(sharedId)}"] .book`);
    if (to) { to.scrollIntoView({ block: 'center' }); to.style.viewTransitionName = 'book'; move?.finished.finally(() => { to.style.viewTransitionName = ''; }); }
  });
  move.finished.catch(() => {});
}
function navBar(active) {
  const items = [['', 'read', 'Read'], ['feed', 'feed', 'Feed'], ['routes', 'route', 'Routes'], ['quiz', 'quiz', 'Quiz'], ['pins', 'pin', 'Pins'], ['you', 'you', 'You']];
  $('#top').innerHTML = `<a class="logo" href="#/"><svg viewBox="12 8 42 48" aria-hidden="true"><path d="M16 12h24a10 10 0 0 0 10 10v30H16z" fill="#e3f06a"/><path d="M23 28h16M23 36h20M23 44h12" stroke="#0f231c" stroke-width="4"/></svg>Bitewise</a>
    <nav class="nav glass" aria-label="Main">${items.map(([path, ic, label]) => `<a href="#/${path}" ${active === path ? 'aria-current="page"' : ''}>${icon(ic)}${label}</a>`).join('')}</nav>`;
}
function render() {
  leave(); leave = () => {};
  if (sheet.open) sheet.close();
  const [, name = '', id = '', extra = '', more = ''] = location.hash.split('/').map(decodeURIComponent);
  document.body.classList.toggle('reading', name === 'read' || name === 'page');
  navBar(name === 'route' ? 'routes' : name === 'book' ? '' : name);
  scrollTo(0, 0);
  ({ '': home, feed: feedPage, book: () => { leave = bookPage(main, id, { toast, confirmSheet }) || leave; }, page: () => { leave = readPage(main, id, extra, more, { icon, toast, sheet }) || leave; }, read: () => reader(id, extra), routes: routesPage, route: () => routePage(id), quiz: () => quizPage(id), pins: pinsPage, you: youPage }[name] || home)();
}
addEventListener('hashchange', () => { transition(render); main.focus({ preventScroll: true }); });

/* Home */
const spot = (p, note) => `<button class="spot" data-act="open" data-id="${esc(p.id)}">${book(p, eaten(p.id), { ribbon: state.pins.some((x) => x.piece === p.id) })}
  <h3>${esc(p.title)}</h3><p class="muted">${esc(p.by)}</p><p class="small muted">${note ? esc(note) : `${KIND[p.kind]}, ${finished(p) ? 'finished' : eaten(p.id) ? `${eaten(p.id)} of ${p.bites.length} bites` : `${p.bites.length} bites`}`}</p></button>`;

function current() {
  const last = [...state.log].reverse().map((l) => pieceById(l.piece)).find((p) => p && !finished(p));
  return last || recommend(1)[0]?.piece || onShelf().find((p) => !eaten(p.id)) || onShelf()[0];
}
function home() {
  const mine = todaysBook(), now = current(), next = now.bites.findIndex((_, i) => !(state.read[now.id] || []).includes(i)), today = readSince(1).length, due = dueMissed().length;
  main.innerHTML = `<section class="hero">
      ${scene({ title: now.title, motif: now.motif || 'wave', cover: now.cover })}
      <div class="words"><h1>Feed your scroll something good</h1>
        <p class="lede">Books, texts and research, cut into one-minute bites. Read them, hear them in 11 languages, then prove you remember.</p>
        <div class="row"><button class="btn go" data-act="open" data-id="${esc(now.id)}">${eaten(now.id) ? 'Keep reading' : state.log.length ? 'Start the next one' : 'Take the first bite'}</button><a class="btn quiet" href="#/feed">Open my feed</a></div></div>
      <div class="layers"><a class="layer back glass" href="#/quiz" style="text-decoration:none">${due ? `${plural(due, 'missed question')} due today` : today ? `${plural(today, 'bite')} today, ready to quiz` : 'Your daily quiz starts after one bite'}</a>
        ${mine ? `<a class="layer front glass" href="#/book/${encodeURIComponent(mine.id)}" style="text-decoration:none"><span class="muted">Today in your book</span><h2>${esc(mine.title)}</h2><span class="muted">${todayLine(mine)}</span></a>` : `<button class="layer front glass" data-act="open" data-id="${esc(now.id)}"><span class="muted">${esc(now.title)}, ${esc(now.by)}</span><h2>${esc(now.bites[Math.max(0, next)].title)}</h2><span class="muted">${esc(now.bites[Math.max(0, next)].body.split('. ')[0])}.</span>${meter(eaten(now.id), now.bites.length)}</button>`}</div>
    </section>
    <section class="section" id="books">${shelfOfBooks()}</section>
    <section class="section" id="shelf" style="padding-top:0"><header><div><h2>On the shelf</h2><p class="muted">Every bite you read takes one out of the book.</p></div>
      <div class="tabs" role="group" aria-label="Filter the shelf">${[['all', 'All'], ['book', 'Books'], ['text', 'Texts'], ['research', 'Research']].map(([k, l]) => `<button data-act="filter" data-k="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div></header>
      <div class="shelf">${shelfItems()}</div></section>
    <section class="section paper make" id="make">${makeForm()}</section>
    <section class="section" id="foryou">${forYou()}</section>
    <footer><span>Bites, voices, translation and marking by Sarvam AI.</span><span>AI can be wrong. Every piece names its source.</span></footer>`;
  const hero = $('.hero');
  if (matchMedia('(pointer: fine)').matches) hero.onpointermove = (e) => { hero.style.setProperty('--lx', 50 + (e.clientX / innerWidth) * 30 + '%'); hero.style.setProperty('--ly', 24 + (e.clientY / innerHeight) * 28 + '%'); };
}
const shelfItems = () => onShelf().filter((p) => filter === 'all' || p.kind === filter).map((p) => spot(p)).join('') || '<p class="muted">Nothing here yet. Bring your own below.</p>';
function makeForm(note = '') {
  const input = {
    link: '<label class="small" for="in">Link to a public article</label><input class="field" id="in" name="url" type="url" inputmode="url" placeholder="https://" required>',
    text: '<label class="small" for="in">A chapter, a paper or your own notes</label><textarea class="field" id="in" name="text" minlength="300" placeholder="Paste a few paragraphs or more" required></textarea>',
    topic: '<label class="small" for="in">Something you want to understand</label><input class="field" id="in" name="topic" maxlength="200" placeholder="How the monsoon works" required>'
  }[makeMode];
  const about = { link: 'Bitewise reads the page and works only from what it says. Paywalled pages will not load.', text: 'Bitewise works only from what you paste. It is saved in this browser, not on a server.', topic: 'Written from what the model knows, with no source behind it. Good for a first look, not for citing.' }[makeMode];
  return `<div><h2>Bring your own reading</h2><p style="font:var(--t-read);margin-top:16px">Give Bitewise the article you keep meaning to finish. You get five bites and a quiz in about a minute.</p></div>
    <form data-form="make"><div class="tabs" role="group" aria-label="What to bring">${[['link', 'Link'], ['text', 'Text'], ['topic', 'Topic']].map(([k, l]) => `<button type="button" data-act="mode" data-k="${k}" aria-pressed="${makeMode === k}">${l}</button>`).join('')}</div>
    ${input}<p class="muted">${about}</p><div id="makenote">${note || (live === false ? '<p class="note bad">This copy of Bitewise has no Sarvam key, so new bites are switched off. The shelf still works.</p>' : '')}</div><button class="btn go">Make bites</button></form>`;
}
function forYou() {
  const picks = recommend(3), rated = Object.keys(state.ratings).length;
  const picked = picks.length ? `<div class="shelf">${picks.map((r) => spot(r.piece, `Because you like ${r.shared.slice(0, 2).join(' and ')}`)).join('')}</div>` : `<p class="muted" style="max-width:36em">${rated ? 'Nothing left on the shelf matches your taste. Look further afield.' : 'Finish something and say whether you liked it. Suggestions start from there.'}</p>`;
  const finds = state.finds?.length ? `<div class="finds" style="margin-top:48px">${state.finds.map((f, i) => `<article class="find"><div><h3>${esc(f.title)}</h3><p class="muted">${esc(f.by)}</p><p>${esc(f.why)}</p><p class="small muted" style="margin-top:8px">${f.catalogue ? `<a href="${esc(f.catalogue)}" target="_blank" rel="noopener">Found on Open Library</a>` : 'Suggested by AI. Not found in the catalogue, so check that it exists.'}</p></div><button class="btn quiet" data-act="makefind" data-i="${i}">Make bites</button></article>`).join('')}</div>` : '';
  return `<header><div><h2>Next on your plate</h2></div>${rated ? '<button class="btn quiet" data-act="finds">Look beyond the shelf</button>' : ''}</header>${picked}${finds}<div id="findnote" style="margin-top:24px"></div>`;
}

let serial = 0;
function adopt(made, more = {}) {
  const covers = ['clay', 'pine', 'plum', 'ochre', 'cobalt', 'moss', 'oxblood'], motifs = ['wave', 'sun', 'peaks', 'links', 'leaf', 'curve'];
  const n = state.made.length;
  const piece = { ...made, id: 'm' + Date.now().toString(36) + serial++, cover: covers[n % covers.length], motif: motifs[n % motifs.length], ...more };
  state.made.unshift(piece); state.made = state.made.slice(0, 200); save();
  return piece;
}
async function make(input, button, noteEl, more) {
  const free = busy(button, 'Reading and cutting');
  noteEl.innerHTML = '';
  try {
    const { piece } = await generate(input.kind, input);
    const mine = adopt(piece, more);
    return mine;
  } catch (err) { noteEl.innerHTML = `<p class="note bad" role="alert">${esc(err.message)}</p>`; return null; } finally { free(); }
}

/* Reader */
const player = new Audio();
function reader(id, extra) {
  const piece = pieceById(id);
  if (!piece) { document.body.classList.remove('reading'); main.innerHTML = '<div class="page"><h1>That piece is not here</h1><p class="intro">It may have been made in another browser.</p><a class="btn go" href="#/">Back to the shelf</a></div>'; return; }
  sharedId = id;
  const route = piece.route && routes().find((r) => r.id === piece.route);
  const source = piece.source || {};
  const from = source.url && /^https:\/\//.test(source.url) ? `<a href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.label || new URL(source.url).hostname)}</a>` : piece.book ? 'Made from this chapter' : source.type === 'ai' ? 'Written by AI with no source. Check before you rely on it.' : 'From text you pasted';
  main.innerHTML = `<div class="reader"><div class="bar"><a class="btn" href="${piece.book ? '#/book/' + encodeURIComponent(piece.book) : route ? '#/route/' + encodeURIComponent(route.id) : '#/'}" aria-label="Back">${icon('back')}</a><div class="mini" data-book></div></div><div class="side" data-book></div>
    <div class="feed" tabindex="0" aria-label="${esc(piece.title)}">
      <section class="stop cover"><div>${book(piece, eaten(id))}<h1>${esc(piece.title)}</h1><p class="muted" style="margin-top:8px">${esc(piece.by)}</p><p class="small muted" style="margin-top:8px">${source.url ? 'Source: ' : ''}${from}</p><div class="row"><button class="btn go" data-act="begin">${eaten(id) && !finished(piece) ? 'Continue' : 'Start reading'}</button></div></div></section>
      ${piece.bites.map((b, i) => `<section class="stop" data-bite="${i}"><div class="sheetwrap paper" style="background:none"><button class="ribbon" data-act="pin" data-i="${i}" aria-pressed="${isPinned(id, i)}" aria-label="Pin this bite"><span></span></button><article class="leaf ${(state.read[id] || []).includes(i) ? 'eaten' : ''}"><h2>${esc(b.title)}</h2><p class="body">${esc(b.body)}</p><div class="slot"></div><div class="foot">${b.deeper ? `<button class="more" data-act="deeper" data-i="${i}" aria-expanded="false">Go deeper</button>` : '<span></span>'}${piece.book && Number.isInteger(b.from) ? `<a class="more" href="#/page/${encodeURIComponent(piece.book)}/${piece.chapter}/${b.from}">Read the passage</a>` : ''}<span class="small muted">${i + 1} of ${piece.bites.length}</span></div></article></div></section>`).join('')}
      <section class="stop" data-end><div class="done"></div></section>
    </div>
    <div class="dock glass"><button class="btn go" data-act="listen">${icon('play')}Listen</button><select aria-label="Language">${LANGUAGES.map(([c, n]) => `<option value="${c}" ${state.lang === c ? 'selected' : ''}>${n}</option>`).join('')}</select><button class="btn" data-act="sayit">${icon('mic')}Say it back</button></div></div>`;

  const feed = $('.feed'), stops = [...feed.children], listenButton = $('[data-act=listen]');
  let at = 0, playing = false, run = 0, dwell, dead = false;
  const biteAt = () => Math.min(piece.bites.length - 1, Math.max(0, at - 1));
  const drawBooks = () => document.querySelectorAll('[data-book]').forEach((el) => { el.innerHTML = book(piece, eaten(id)); });
  const setPlaying = (on, label) => { playing = on; listenButton.innerHTML = label ? `${label} ${dots}` : on ? icon('pause') + 'Pause' : icon('play') + 'Listen'; };
  const scrollTo_ = (i) => stops[i]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const useLang = (l) => { if (!state.langs.includes(l)) { state.langs.push(l); save(); } };

  async function localised(i) {
    const b = piece.bites[i];
    if (state.lang === 'en-IN') return b;
    const [title, body, deeper] = await translate([b.title, b.body, ...(b.deeper ? [b.deeper] : [])], state.lang);
    return { title, body, deeper };
  }
  async function paint(i) {
    const stop = stops[i + 1], leaf = $('.leaf', stop), lang = state.lang;
    if (!leaf || leaf.dataset.lang === lang) return;
    leaf.classList.toggle('busy', lang !== 'en-IN');
    try {
      const b = await localised(i);
      if (dead || state.lang !== lang) return;
      leaf.dataset.lang = lang; leaf.lang = lang.slice(0, 2);
      $('h2', leaf).textContent = b.title; $('.body', leaf).textContent = b.body;
      const open = $('.deeper', leaf); if (open) open.textContent = b.deeper;
      useLang(lang);
    } catch (err) {
      if (dead || state.lang !== lang) return;
      toast(err.message); state.lang = 'en-IN'; save(); $('.dock select').value = 'en-IN'; paint(i);
    } finally { leaf.classList.remove('busy'); }
  }
  function finish(i) {
    const first = markRead(piece, i);
    useLang(state.lang);
    $('.leaf', stops[i + 1]).classList.add('eaten');
    if (streak() >= 3) state.flags.streak3 = true;
    if (first) { drawBooks(); drawEnd(); if (finished(piece) && route && routeDone(route)) toast(`Route finished. ${route.title} badge earned.`); }
  }
  function drawEnd() {
    const r = state.ratings[id], left = piece.bites.length - eaten(id), next = route && route.steps.findIndex((_, i) => !stepDone(route, i));
    $('.done').innerHTML = left ? `${book(piece, eaten(id))}<h2>${plural(left, 'bite')} left on the plate</h2><button class="btn go" data-act="begin">Go back to it</button>` : `${book(piece, eaten(id))}<h2>All eaten. Was it any good?</h2><div class="rate" role="group" aria-label="Rate this">${[['love', 'Loved it'], ['good', 'It was fine'], ['no', 'Not for me']].map(([k, l]) => `<button data-act="rate" data-k="${k}" aria-pressed="${r === k}">${l}</button>`).join('')}</div>${piece.quiz.length ? `<a class="btn go" href="#/quiz/${encodeURIComponent(id)}">Quiz me on this</a>` : ''}${route ? `<a class="btn quiet" href="#/route/${encodeURIComponent(route.id)}">${next >= 0 ? 'Next: ' + esc(route.steps[next].title) : 'See the finished route'}</a>` : piece.book ? `<a class="btn quiet" href="#/book/${encodeURIComponent(piece.book)}">Back to the book</a>` : '<a class="btn quiet" href="#/">Back to the shelf</a>'}`;
  }
  function stopAudio() { run++; player.pause(); player.onended = null; if (window.speechSynthesis) speechSynthesis.cancel(); setPlaying(false); }

  async function play() {
    const mine = ++run;
    if (at === 0 || at > piece.bites.length) { const i = at === 0 ? firstUnread() : 0; at = i + 1; scrollTo_(at); }
    const i = biteAt();
    setPlaying(true, 'Getting voice');
    const advance = () => {
      if (mine !== run || dead) return;
      finish(i);
      if (i + 1 < piece.bites.length) { at = i + 2; scrollTo_(at); play(); } else { stopAudio(); scrollTo_(i + 2); }
    };
    try {
      const b = await localised(i);
      const url = await speak(`${b.title}. ${b.body}`, state.lang, state.speaker, state.pace);
      if (mine !== run || dead) return;
      player.src = url; player.onended = advance;
      await player.play();
      if (mine !== run || dead) return;
      setPlaying(true); useLang(state.lang);
      if (i + 1 < piece.bites.length) localised(i + 1).then((n) => speak(`${n.title}. ${n.body}`, state.lang, state.speaker, state.pace)).catch(() => {});
    } catch (err) {
      if (mine !== run || dead) return;
      if (err.name === 'NotAllowedError') { setPlaying(false); toast('Tap Listen once more to start the audio.'); return; }
      if (err.name === 'AbortError') return;
      if (state.lang === 'en-IN' && window.speechSynthesis) {
        toast(err.code === 'no_key' ? 'No Sarvam key here, so this is your device voice.' : 'Sarvam voice is unavailable, so this is your device voice.');
        const u = new SpeechSynthesisUtterance(`${piece.bites[i].title}. ${piece.bites[i].body}`);
        u.lang = 'en-IN'; u.rate = state.pace; u.onend = advance; u.onerror = () => { if (mine === run) setPlaying(false); };
        speechSynthesis.speak(u); setPlaying(true);
      } else { setPlaying(false); toast(err.message); }
    }
  }
  const firstUnread = () => Math.max(0, piece.bites.findIndex((_, i) => !(state.read[id] || []).includes(i)));

  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const i = stops.indexOf(e.target);
      clearTimeout(dwell);
      if (playing && i !== at) stopAudio();
      at = i;
      if (i >= 1 && i <= piece.bites.length) { paint(i - 1); dwell = setTimeout(() => { if (!playing) finish(i - 1); }, 4000); }
      if (e.target.hasAttribute('data-end')) drawEnd();
    }
  }, { root: feed, threshold: 0.6 });
  stops.forEach((s) => watch.observe(s));
  drawBooks(); drawEnd();
  const jump = extra === '' ? -1 : Number(extra);
  if (Number.isInteger(jump) && piece.bites[jump]) { at = jump + 1; feed.scrollTop = innerHeight * at; }
  $('.dock select').onchange = (e) => { const was = playing; stopAudio(); state.lang = e.target.value; save(); piece.bites.forEach((_, i) => { if (i === biteAt()) paint(i); }); if (was) play(); };
  const keys = (e) => {
    if (sheet.open || /SELECT|INPUT|TEXTAREA|BUTTON|A/.test(e.target.tagName)) return;
    if (e.key === ' ') { e.preventDefault(); playing ? stopAudio() : play(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); scrollTo_(at + (e.key === 'ArrowDown' ? 1 : -1)); }
    if (e.key === 'Escape') history.back();
  };
  addEventListener('keydown', keys);
  readerActs = {
    begin: () => scrollTo_(firstUnread() + 1), listen: () => (playing ? stopAudio() : play()),
    pin: (b) => { const on = togglePin(id, +b.dataset.i); b.setAttribute('aria-pressed', on); toast(on ? 'Pinned' : 'Unpinned'); },
    deeper: async (b) => {
      const leaf = b.closest('.leaf'), open = b.getAttribute('aria-expanded') === 'true';
      b.setAttribute('aria-expanded', !open); b.textContent = open ? 'Go deeper' : 'Close';
      if (open) { $('.slot', leaf).innerHTML = ''; return; }
      $('.slot', leaf).innerHTML = `<p class="deeper">${dots}</p>`;
      const text = await localised(+b.dataset.i).then((x) => x.deeper, () => piece.bites[+b.dataset.i].deeper);
      const el = $('.deeper', leaf); if (el) { el.textContent = text; el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    },
    sayit: () => { stopAudio(); sayItBack(piece, biteAt()); },
    rate: (b) => { state.ratings[id] = b.dataset.k; state.finds = null; save(); drawEnd(); toast('Noted. Your suggestions just changed.'); }
  };
  leave = () => { dead = true; stopAudio(); clearTimeout(dwell); watch.disconnect(); removeEventListener('keydown', keys); readerActs = {}; };
}
let readerActs = {};

/* Say it back: explain the idea aloud, get marked */
function sayItBack(piece, i) {
  const bite = piece.bites[i];
  let recorder, stream, timer, ctx, closed = false;
  const quiet = () => { clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); stream = ctx = null; };
  sheet.innerHTML = `<div class="stack"><div class="head"><div><h2>Explain it in your own words</h2><p class="muted" style="margin-top:8px">${esc(bite.title)}. Any Indian language, up to 28 seconds.</p></div><button class="close" data-act="closesheet" aria-label="Close">${icon('close')}</button></div><div id="say"></div></div>`;
  const box = $('#say');
  function ask(note = '') {
    box.innerHTML = `<button class="mic" type="button" aria-label="Start recording">${icon('mic')}</button><p id="saystate" class="muted" style="text-align:center" role="status">Tap, then talk as if to a friend</p>${note ? `<p class="note bad" role="alert" style="margin-top:16px">${esc(note)}</p>` : ''}
      <details style="margin-top:24px"><summary style="cursor:pointer">Type it instead</summary><form class="stack" style="margin-top:16px"><textarea class="field" style="min-height:96px" required aria-label="Your explanation"></textarea><button class="btn go">Mark my answer</button></form></details>`;
    $('.mic', box).onclick = record;
    $('form', box).onsubmit = (e) => { e.preventDefault(); mark($('textarea', box).value); };
  }
  async function record() {
    if (recorder?.state === 'recording') { recorder.stop(); return; }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { ask('The microphone is blocked. Allow it in your browser, or type your answer.'); return; }
    if (closed) { quiet(); return; }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => window.MediaRecorder?.isTypeSupported(t));
    if (!type) { quiet(); ask('This browser cannot record audio. Type your answer instead.'); return; }
    recorder = new MediaRecorder(stream, { mimeType: type });
    const parts = []; recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = async () => {
      quiet(); if (closed) return;
      box.innerHTML = `<p role="status">Listening back ${dots}</p>`;
      try { const heard = await transcribe(new Blob(parts, { type: type.split(';')[0] })); if (!closed) mark(heard.transcript); } catch (err) { if (!closed) ask(err.message); }
    };
    recorder.start();
    const mic = $('.mic', box); mic.classList.add('on'); mic.innerHTML = icon('stop'); mic.setAttribute('aria-label', 'Stop recording');
    let left = 28; const say = () => { $('#saystate').textContent = `Recording, ${left}s left. Tap to finish.`; }; say();
    timer = setInterval(() => { left--; if (left <= 0) recorder.stop(); else say(); }, 1000);
    try {
      ctx = new AudioContext(); const an = ctx.createAnalyser(); ctx.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(an.fftSize);
      const loop = () => { if (!ctx) return; an.getByteTimeDomainData(buf); mic.style.setProperty('--level', Math.min(1, Math.max(...buf.map((v) => Math.abs(v - 128))) / 60)); requestAnimationFrame(loop); }; loop();
    } catch { /* the level ring is optional */ }
  }
  async function mark(answer) {
    if (!answer.trim()) { ask('Say or type something first.'); return; }
    box.innerHTML = `<blockquote class="note">${esc(answer)}</blockquote><p style="margin-top:16px" role="status">Marking ${dots}</p>`;
    try {
      const g = await generate('grade', { idea: bite, answer });
      if (closed) return;
      const key = `say:${piece.id}:${i}`, best = state.flags[key] || 0;
      if (g.score > best) { state.crumbs += (g.score - best) * 10; state.flags[key] = g.score; }
      if (g.score === 3) state.flags.saidit = true;
      save();
      box.innerHTML = `<div class="stack"><div class="row"><span class="score" role="img" aria-label="${g.score} out of 3">${[1, 2, 3].map((n) => `<i class="${n <= g.score ? 'on' : ''}"></i>`).join('')}</span><h3>${['Missed it', 'A fragment', 'You have the idea', 'Nailed it'][g.score]}</h3></div><blockquote class="note">${esc(answer)}</blockquote><p>${esc(g.got)}</p>${g.missed ? `<p><b>What was missing:</b> ${esc(g.missed)}</p>` : ''}${g.nudge ? `<p><b>Think about:</b> ${esc(g.nudge)}</p>` : ''}<div class="row"><button class="btn quiet" data-again>Try again</button><button class="btn go" data-act="closesheet">Keep reading</button></div></div>`;
      $('[data-again]', box).onclick = () => ask();
    } catch (err) { if (!closed) ask(err.message); }
  }
  ask();
  sheet.onclose = () => { closed = true; if (recorder?.state === 'recording') recorder.stop(); quiet(); };
  sheet.showModal();
}

function confirmSheet(title, text, label, run) {
  sheet.onclose = null;
  sheet.innerHTML = `<div class="stack"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn quiet" data-act="closesheet">Keep it</button><button class="btn go" data-yes>${esc(label)}</button></div></div>`;
  $('[data-yes]', sheet).onclick = () => { sheet.close(); run(); };
  sheet.showModal();
}

/* Quiz */
const shuffled = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mix = (q) => { const order = shuffled([0, 1, 2, 3]); return { ...q, options: order.map((o) => q.options[o]), answer: order.indexOf(q.answer), from: q }; };
function quizPage(id) {
  const piece = id && pieceById(id);
  if (piece) { runQuiz(piece.quiz, piece.title, piece); return; }
  const today = [...readSince(1), ...markedSince(1)], week_ = [...readSince(7), ...markedSince(7)], due = dueMissed();
  main.innerHTML = `<div class="page"><h1>Prove you remember</h1><p class="intro">Questions come from what you read. Anything you miss comes back the next day.</p><div class="choices">
    <button class="choice glass" data-act="recap" data-days="1" ${today.length || due.length ? '' : 'disabled'}><h2>Today</h2><span class="muted">${today.length ? `${plural(today.length, 'bite')} read${due.length ? `, plus ${plural(due.length, 'missed question')}` : ''}` : due.length ? plural(due.length, 'missed question') : 'Nothing read yet'}</span></button>
    <button class="choice glass" data-act="recap" data-days="7" ${week_.length ? '' : 'disabled'}><h2>This week</h2><span class="muted">${week_.length ? `${plural(week_.length, 'bite')} from ${plural(new Set(week_.map((r) => r.piece.id)).size, 'piece')}` : 'Nothing read yet'}</span></button></div>
    ${today.length || week_.length || due.length ? '' : '<p style="margin-top:32px"><a class="btn go" href="#/">Take a first bite</a></p>'}</div>`;
}
// Highlights are worth remembering too, so recaps draw on them.
const markedSince = (days) => { const from = new Date(); from.setDate(from.getDate() - days + 1); return state.marks.filter((m) => m.day >= dayKey(from)).map((m) => ({ piece: { title: state.books.find((b) => b.id === m.book)?.title || 'A book', quiz: [], id: m.book }, bite: { title: 'A highlighted passage', body: m.text + (m.note ? ' Reader note: ' + m.note : '') } })); };
async function recap(days, button) {
  const seen = [...readSince(days), ...markedSince(days)], due = days === 1 ? dueMissed() : [];
  const here = location.hash, free = busy(button, 'Writing your questions');
  let fresh = [], note = '';
  if (seen.length) {
    try { if (live === false) throw Object.assign(new Error(), { code: 'no_key' }); fresh = (await generate('quiz', { bites: shuffled(seen).slice(0, 10).map((s) => ({ piece: s.piece.title, title: s.bite.title, body: s.bite.body })) })).quiz; } catch {
      note = 'Using the saved questions for these pieces.';
      fresh = shuffled([...new Set(seen.map((s) => s.piece))].flatMap((p) => p.quiz)).slice(0, 6);
    }
  }
  free();
  if (location.hash !== here) return;
  const dueText = new Set(due.map((d) => d.q));
  const all = [...due.slice(0, 4), ...fresh.filter((q) => !dueText.has(q.q))];
  if (!all.length) { toast('No questions for these yet. Read one more piece.'); return; }
  if (note) toast(note);
  runQuiz(all, days === 1 ? 'Today' : 'This week');
}
function runQuiz(list, label, piece) {
  const questions = shuffled(list).slice(0, 10).map(mix);
  let n = 0, right = 0;
  const draw = () => {
    if (n >= questions.length) return result();
    const q = questions[n];
    main.innerHTML = `<div class="page"><div class="quiz"><p class="muted" style="margin-bottom:24px">${esc(label)}</p><div class="deck paper ${n === questions.length - 1 ? 'last' : ''}" style="background:none"><div class="card"><p class="count muted">Question ${n + 1} of ${questions.length}</p><h2 tabindex="-1">${esc(q.q)}</h2><div class="options">${q.options.map((o, i) => `<button class="option" data-o="${i}">${esc(o)}</button>`).join('')}</div><div id="after" aria-live="polite"></div></div></div></div></div>`;
    $('.card h2').focus({ preventScroll: true });
    main.querySelectorAll('.option').forEach((b) => { b.onclick = () => {
      const ok = +b.dataset.o === q.answer;
      main.querySelectorAll('.option').forEach((x) => { x.disabled = true; if (+x.dataset.o === q.answer) { x.classList.add('right'); x.innerHTML += '<b>Correct</b>'; } });
      if (ok) { right++; state.crumbs += 10; clearMissed(q.from); } else { b.classList.add('wrong'); b.innerHTML += '<b>Your pick</b>'; clearMissed(q.from); const { due, ...plain } = q.from; addMissed(plain); }
      save();
      $('#after').innerHTML = `<p class="why">${esc(q.why)}</p><button class="btn go">${n + 1 < questions.length ? 'Next question' : 'See how you did'}</button>`;
      const next = $('#after .btn'); next.onclick = () => { n++; draw(); }; next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }; });
  };
  const result = () => {
    const all = right === questions.length, share = right / questions.length;
    if (all && questions.length >= 3) state.flags.perfect = true;
    save();
    main.innerHTML = `<div class="page"><div class="quiz"><div class="deck paper last" style="background:none"><div class="card"><p class="count muted">${esc(label)}</p><h2 style="font:var(--t-h2)">${right} of ${questions.length} right</h2><p style="font:var(--t-read);background:var(--page)">${all ? 'All of it stuck. Try saying one back aloud to be sure.' : share >= 0.5 ? 'Most of it stuck. What you missed comes back tomorrow.' : 'Not much stuck this time. Read it once more, then try again.'}</p><div class="row" style="margin-top:32px"><button class="btn go" data-retry>Try again</button><a class="btn quiet" href="${piece ? '#/read/' + encodeURIComponent(piece.id) : '#/'}">${piece ? 'Back to the piece' : 'Back to the shelf'}</a></div></div></div></div></div>`;
    $('[data-retry]').onclick = () => runQuiz(list, label, piece);
  };
  draw();
}

/* Routes */
function routesPage(note = '') {
  main.innerHTML = `<div class="page room"><h1>Learn something step by step</h1><p class="intro">A route puts the ideas in order, so each one leans on the last. Finish every step to earn its badge.</p>
    <div class="routes">${routes().map((r) => `<button class="routeline" data-act="route" data-id="${esc(r.id)}"><span><h3>${esc(r.title)}</h3><span class="muted">${esc(r.summary)}</span></span>${meter(r.steps.filter((_, i) => stepDone(r, i)).length, r.steps.length)}</button>`).join('')}</div>
    <h2 style="font:var(--t-h3);margin-bottom:16px">Plan a new route</h2><form class="newroute" data-form="route"><label class="small" for="topic">What do you want to learn?</label><input class="field" id="topic" name="topic" maxlength="120" required placeholder="Rust, Mughal history, reading a balance sheet"><label class="small" for="level">Where are you starting from?</label><select class="field" id="level" name="level"><option value="new">From zero</option><option value="some">I know a little</option></select><div id="routenote">${note}</div><button class="btn go">Plan my route</button></form></div>`;
}
function routePage(id) {
  const r = routes().find((x) => x.id === id);
  if (!r) return routesPage();
  const now = r.steps.findIndex((_, i) => !stepDone(r, i));
  main.innerHTML = `<div class="page"><h1>${esc(r.title)}</h1><p class="intro">${esc(r.summary)}</p>${now < 0 ? `<div class="row" style="margin-bottom:40px">${seal(r.title.slice(0, 2), true)}<h2 style="font:var(--t-h3)">Badge earned</h2></div>` : ''}<div id="stepnote"></div><div class="steps">${r.steps.map((s, i) => { const done = stepDone(r, i); return `<button class="step" data-act="step" data-r="${esc(id)}" data-i="${i}">${slab(done ? 'done' : i === now ? 'now' : 'later', i + 1)}<span><h3>${esc(s.title)}</h3><span class="muted" data-why>${esc(s.why)}</span>${i === now || done ? `<ul class="small">${s.concepts.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}</span></button>`; }).join('')}</div></div>`;
}

/* Feed */
let feed;
function feedPage() {
  feed = mountFeed(main, { icon, toast, adopt, go, isLive: () => live });
  leave = feed.leave;
}

/* Pins and profile */
const pinCard = (p) => `<article class="pin paper"><button class="ribbon" data-act="unpin" data-id="${esc(p.piece)}" data-i="${p.bite}" aria-pressed="true" aria-label="Unpin"><span></span></button><h3>${esc(p.on.bites[p.bite].title)}</h3><p>${esc(p.on.bites[p.bite].body)}</p><a class="small" href="#/read/${encodeURIComponent(p.piece)}/${p.bite}">${esc(p.on.title)}</a></article>`;
function pinsPage() {
  const list = state.pins.map((p) => ({ ...p, on: pieceById(p.piece) })).filter((p) => p.on?.bites[p.bite]);
  const quotes = state.marks.filter((m) => m.pinned);
  if (quotes.length) {
    main.innerHTML = `<div class="page"><h1>Pinned</h1><h2 style="font:var(--t-h3);margin:32px 0 24px">Quotes</h2><div class="pins">${quotes.map(quoteCard).join('')}</div>${list.length ? `<h2 style="font:var(--t-h3);margin:40px 0 24px">Bites</h2><div class="pins">${list.map(pinCard).join('')}</div>` : ''}</div>`;
    return;
  }
  main.innerHTML = `<div class="page"><h1>Pinned</h1>${list.length ? `<p class="intro">${plural(list.length, 'bite')} you wanted to keep.</p><div class="pins">${list.map(pinCard).join('')}</div>` : '<div class="empty"><p class="intro" style="margin-bottom:0">Pull the ribbon at the top of any bite and it lands here.</p><a class="btn go" href="#/">Find something to pin</a></div>'}</div>`;
}
function youPage() {
  const days = week(), most = Math.max(1, ...days.map((d) => d.count)), list = badges();
  main.innerHTML = `<div class="page room"><h1>You</h1><dl class="stats"><div><dt>Crumbs</dt><dd>${state.crumbs}</dd></div><div><dt>Day streak</dt><dd>${streak()}</dd></div><div><dt>Pieces finished</dt><dd>${[...onShelf()].filter(finished).length}</dd></div></dl>
    <h2 style="font:var(--t-h3)">Bites this week</h2><ul class="weekbars">${days.map((d) => `<li><span>${d.count || ''}</span><i style="height:${d.count ? Math.max(8, (d.count / most) * 80) : 2}px"></i><span>${new Date(d.day + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short' })}</span></li>`).join('')}</ul>
    <h2 style="font:var(--t-h3)">Badges</h2><ul class="badges">${list.map((b) => `<li>${seal(b.mark, b.earned)}<b>${esc(b.name)}</b><span class="small muted">${b.earned ? 'Earned' : esc(b.how)}</span></li>`).join('')}</ul>
    <h2 style="font:var(--t-h3)">What your feed shows</h2><p class="muted" style="margin:8px 0 16px">Your swipes adjust this too.</p>${topicChips()}
    <h2 style="font:var(--t-h3);margin-top:48px">Morning stories</h2><div class="settings" style="margin-bottom:64px">${NEWS.map(([k, l]) => `<label class="tick"><input type="checkbox" data-news="${k}" ${state.newsSources.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}
      <form data-form="addfeed" class="settings" style="margin:0"><label>Add a Substack or another RSS feed<input class="field" name="url" type="url" placeholder="https://name.substack.com" required></label><button class="btn quiet" ${state.feeds.length >= 3 ? 'disabled' : ''}>${state.feeds.length >= 3 ? 'Three is the limit for now' : 'Add this feed'}</button></form>
      ${state.feeds.length ? `<ul class="feeds">${state.feeds.map((f, i) => `<li><span>${esc(f.replace('https://', ''))}</span><button class="more" data-act="dropfeed" data-i="${i}">Remove</button></li>`).join('')}</ul>` : ''}</div>
    <h2 style="font:var(--t-h3)">Reading voice</h2><div class="settings"><label>Language<select class="field" data-set="lang">${LANGUAGES.map(([c, n]) => `<option value="${c}" ${state.lang === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Voice<select class="field" data-set="speaker">${[['shubh', 'Shubh'], ['ishita', 'Ishita'], ['ritu', 'Ritu'], ['aditya', 'Aditya']].map(([c, n]) => `<option value="${c}" ${state.speaker === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Speed<select class="field" data-set="pace">${[[0.85, 'Slower'], [1, 'Normal'], [1.2, 'Faster']].map(([c, n]) => `<option value="${c}" ${state.pace === c ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="muted">Your reading, pins and badges are saved in this browser only.</p><button class="btn quiet" data-act="reset">Erase my progress</button></div></div>`;
  main.querySelectorAll('[data-set]').forEach((el) => { el.onchange = () => { state[el.dataset.set] = el.dataset.set === 'pace' ? +el.value : el.value; save(); toast('Saved'); }; });
  main.querySelectorAll('[data-news]').forEach((el) => { el.onchange = () => { state.newsSources = NEWS.map(([k]) => k).filter((k) => (k === el.dataset.news ? el.checked : state.newsSources.includes(k))); save(); toast('Saved'); }; });
}

/* One listener for every button */
const acts = {
  open: (b) => { sharedId = b.dataset.id; go('#/read/' + encodeURIComponent(b.dataset.id)); },
  jump: (b) => { document.getElementById(b.dataset.to).scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#in')?.focus({ preventScroll: true }), 500); },
  filter: (b) => { filter = b.dataset.k; transition(() => { $('.shelf').innerHTML = shelfItems(); document.querySelectorAll('[data-act=filter]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.k === filter)); }); },
  mode: (b) => { makeMode = b.dataset.k; $('#make').innerHTML = makeForm(); $(`[data-act=mode][data-k=${makeMode}]`).focus(); },
  finds: async (b) => {
    const free = busy(b, 'Looking');
    try { state.finds = (await generate('finds', tasteForAi())).finds; save(); if ($('#foryou')) $('#foryou').innerHTML = forYou(); } catch (err) { free(); if ($('#findnote')) $('#findnote').innerHTML = `<p class="note bad" role="alert">${esc(err.message)}</p>`; }
  },
  makefind: async (b) => { const f = state.finds[+b.dataset.i], here = location.hash; const p = await make({ kind: 'topic', topic: `${f.title} by ${f.by}` }, b, $('#findnote')); if (p) land(p, here); },
  recap: (b) => recap(+b.dataset.days, b),
  route: (b) => go('#/route/' + encodeURIComponent(b.dataset.id)),
  step: async (b) => {
    const r = routes().find((x) => x.id === b.dataset.r), i = +b.dataset.i, key = `step:${r.id}:${i}`, have = state.flags[key] || r.steps[i].piece, here = location.hash;
    if (have && pieceById(have)) return go('#/read/' + encodeURIComponent(have));
    const why = $('[data-why]', b); b.disabled = true; why.innerHTML = `Writing this step ${dots}`; $('#stepnote').innerHTML = '';
    try {
      const { piece } = await generate('topic', { topic: `${r.steps[i].title}: ${r.steps[i].concepts.join(', ')}`, context: r.title });
      const mine = adopt(piece, { hidden: true, route: r.id, step: i }); state.flags[key] = mine.id; save(); land(mine, here);
    } catch (err) { why.textContent = r.steps[i].why; if ($('#stepnote')) { $('#stepnote').innerHTML = `<p class="note bad" role="alert" style="margin-bottom:24px">${esc(err.message)}</p>`; $('#stepnote').scrollIntoView({ block: 'center', behavior: 'smooth' }); } } finally { b.disabled = false; }
  },
  unpin: (b) => { togglePin(b.dataset.id, +b.dataset.i); transition(pinsPage); toast('Unpinned'); },
  topic: (b) => { const t = b.dataset.k, on = !state.topics.includes(t); state.topics = on ? [...state.topics, t] : state.topics.filter((x) => x !== t); b.setAttribute('aria-pressed', on); save(); },
  startfeed: () => feed.start(),
  dropfeed: (b) => { state.feeds.splice(+b.dataset.i, 1); save(); youPage(); toast('Removed'); },
  closesheet: () => sheet.close(),
  reset: () => { sheet.onclose = null; sheet.innerHTML = '<div class="stack"><h2>Erase everything?</h2><p>Your progress, pins, badges and the pieces you made will be gone from this browser. This cannot be undone.</p><div class="row"><button class="btn quiet" data-act="closesheet">Keep it</button><button class="btn go" data-act="erase">Erase my progress</button></div></div>'; sheet.showModal(); },
  erase: () => { reset(); indexedDB.deleteDatabase?.('bitewise'); sheet.close(); youPage(); toast('Erased'); }
};
const land = (piece, here) => { if (location.hash === here) go('#/read/' + encodeURIComponent(piece.id)); else toast(`"${piece.title}" is ready on your shelf.`); };
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  (readerActs[b.dataset.act] || acts[b.dataset.act])?.(b);
});
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
useAdopt(adopt);
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'bookfile' || !e.target.files[0]) return;
  const file = e.target.files[0], input = e.target, note = (t) => { const el = $('#booknote'); if (el) { el.className = 'muted'; el.innerHTML = `${esc(t)} ${dots}`; } };
  input.disabled = true;
  try { const id = await addBook(file, note); if ($('#booknote')) go('#/book/' + id); else toast('Your book is on the shelf.'); } catch (err) { const el = $('#booknote'); if (el) { el.className = 'note bad'; el.textContent = err.message; } else toast(err.message); } finally { input.disabled = false; input.value = ''; }
});
document.addEventListener('submit', async (e) => {
  const form = e.target.dataset.form;
  if (!form) return;
  e.preventDefault();
  const values = Object.fromEntries(new FormData(e.target)), button = $('.btn.go', e.target), here = location.hash;
  if (form === 'make') { const p = await make({ kind: makeMode, ...values }, button, $('#makenote')); if (p) land(p, here); }
  if (form === 'addfeed') {
    let url = values.url.trim().replace(/\/+$/, '');
    if (!url.startsWith('https://')) { toast('Use a link that starts with https://'); return; }
    if (/^https:\/\/[^/]+\.substack\.com$/.test(url)) url += '/feed';
    if (!state.feeds.includes(url)) state.feeds.push(url);
    state.feeds = state.feeds.slice(0, 3); save(); youPage(); toast('Added. Open your feed to load it.');
  }
  if (form === 'route') {
    const free = busy(button, 'Planning');
    try { const { route } = await generate('route', values); route.id = 'r' + Date.now().toString(36); state.routes.unshift(route); save(); if (location.hash === here) go('#/route/' + route.id); else toast(`Your ${route.title} route is ready.`); } catch (err) { if ($('#routenote')) $('#routenote').innerHTML = `<p class="note bad" role="alert">${esc(err.message)}</p>`; } finally { free(); }
  }
});

render();
health().then((ok) => { live = ok; if (!ok && $('#makenote') && !$('#in').value) $('#make').innerHTML = makeForm(); });
