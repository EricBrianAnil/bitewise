// The feed: one card at a time, swiped left or right. Every swipe teaches it what to show next.
import { state, save, pieces, markRead, togglePin, isPinned, taste, dayKey } from './store.js';
import { generate, getNews } from './api.js';
import { esc } from './iso.js';

export const TOPICS = ['philosophy', 'psychology', 'science', 'history', 'poetry', 'fiction', 'india', 'strategy', 'ai', 'programming', 'nature', 'space', 'world', 'learning'];
export const NEWS = [['world', 'World stories from Global Voices'], ['space', 'Space and science from NASA']];
const DAILY_WRITES = 5;

export const topicChips = () => `<div class="chips" role="group" aria-label="Topics">${TOPICS.map((t) => `<button type="button" class="chip" data-act="topic" data-k="${t}" aria-pressed="${state.topics.includes(t)}">${t === 'ai' ? 'AI' : t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>`;

function score(card, tastes) {
  return card.tags.reduce((sum, t) => sum + Math.max(-4, Math.min(4, tastes[t] || 0)) + (state.topics.includes(t) ? 2 : 0), 0) / Math.sqrt(card.tags.length || 1) + Math.random() * 1.5;
}
function biteCards() {
  const tastes = taste();
  const cards = pieces().filter((p) => !p.route).flatMap((p) => p.bites.map((b, i) => ({ id: `${p.id}:${i}`, kind: 'bite', piece: p, index: i, title: b.title, body: b.body, tags: p.tags, from: `${p.title}, ${p.by}` })))
    .filter((c) => !state.seen[c.id] && !(state.read[c.piece.id] || []).includes(c.index))
    .map((c) => ({ c, s: score(c, tastes) })).sort((a, b) => b.s - a.s).map((x) => x.c);
  // Avoid two cards in a row from the same piece while there is a choice.
  const out = [];
  while (cards.length) { const last = out.at(-1)?.piece.id; const i = cards.findIndex((c) => c.piece.id !== last); out.push(cards.splice(Math.max(0, i), 1)[0]); }
  return out;
}
const newsCards = () => (state.news?.items || []).map((n) => ({ ...n, id: 'n:' + n.link, kind: 'news', from: n.source })).filter((c) => !state.seen[c.id]);

export function queue() {
  const bites = biteCards(), news = newsCards();
  const morning = new Date().getHours() < 12;
  const out = news.splice(0, morning ? 3 : 1);
  for (const b of bites) { out.push(b); if (out.length % 4 === 3 && news.length) out.push(news.shift()); }
  return [...out, ...news];
}

export function mountFeed(main, { icon, toast, adopt, go, isLive }) {
  let cards = [], dead = false, writing = false, newsState = '';
  const $ = (s) => main.querySelector(s);

  function choose() {
    main.innerHTML = `<div class="page"><h1>What do you want more of?</h1><p class="intro">Pick a few to start. After that, your swipes decide.</p>${topicChips()}<p style="margin-top:40px"><button class="btn go" data-act="startfeed">Start scrolling</button></p></div>`;
  }
  function start() {
    state.flags.feed = true; save();
    main.innerHTML = `<div class="feedpage"><header><h1>${new Date().getHours() < 12 ? 'Your morning feed' : 'Your feed'}</h1><p class="muted" id="feednote" role="status"></p></header><div class="stack3" id="deck"></div>
      <div class="swipes"><button class="round" data-swipe="-1" aria-label="Less like this">${icon('close')}</button><button class="btn quiet" data-swipe="pin">Pin</button><button class="round yes" data-swipe="1" aria-label="More like this">${icon('heart')}</button></div><p class="small muted hint">Left for less like this, right for more. Arrow keys work too.</p></div>`;
    main.querySelectorAll('[data-swipe]').forEach((b) => { b.onclick = () => (b.dataset.swipe === 'pin' ? pin() : fling(+b.dataset.swipe)); });
    cards = queue(); draw(); loadNews(); more();
  }
  const face = (c) => `<p class="from">${c.kind === 'news' ? '<b>News</b> ' : ''}${esc(c.from)}</p><h2>${esc(c.title)}</h2><p class="body">${esc(c.body)}</p><p class="act">${c.kind === 'news' ? `<a href="${esc(c.link)}" target="_blank" rel="noopener">Read the original</a>${c.ai ? '<span class="small">Shortened by AI</span>' : ''}` : `<a href="#/read/${encodeURIComponent(c.piece.id)}/${c.index}">Open the full piece</a>`}</p>`;
  function draw() {
    const deck = $('#deck'); if (!deck) return;
    main.querySelectorAll('[data-swipe]').forEach((b) => { b.disabled = !cards.length; });
    if (!cards.length) {
      deck.innerHTML = `<div class="fcard end"><h2>${writing ? 'Writing more for you' : 'You reached the end'}</h2><p class="body">${writing ? 'New bites on what you like. This can take up to a minute.' : 'Feeds do not usually have one. Quiz yourself on what you read, or go round again.'}</p>${writing ? '' : '<p class="act"><a class="btn go" href="#/quiz">Quiz me</a><button class="btn quiet" data-again>Show skipped ones again</button></p>'}</div>`;
      const again = $('[data-again]'); if (again) again.onclick = () => { state.seen = {}; save(); cards = queue(); draw(); if (!cards.length) toast('You have read everything here. Bring your own from the home page.'); };
      return;
    }
    deck.innerHTML = cards.slice(0, 3).map((c, i) => `<article class="fcard ${c.kind}" style="--i:${i}" ${i ? 'aria-hidden="true" inert' : ''}>${face(c)}<span class="stamp more">More</span><span class="stamp less">Less</span></article>`).reverse().join('');
    const label = $('[data-swipe=pin]'), top = cards[0];
    label.style.visibility = top.kind === 'news' ? 'hidden' : ''; label.textContent = top.kind === 'bite' && isPinned(top.piece.id, top.index) ? 'Pinned' : 'Pin';
    grab(deck.lastElementChild);
  }
  function pin() { const c = cards[0]; if (c?.kind !== 'bite') return; const on = togglePin(c.piece.id, c.index); $('[data-swipe=pin]').textContent = on ? 'Pinned' : 'Pin'; toast(on ? 'Pinned' : 'Unpinned'); }
  function settle(c, way) {
    state.seen[c.id] = dayKey();
    for (const t of c.tags) state.interests[t] = Math.max(-6, Math.min(6, (state.interests[t] || 0) + way * 0.5));
    if (way > 0 && c.kind === 'bite') markRead(c.piece, c.index);
    const ids = Object.keys(state.seen); if (ids.length > 1500) for (const id of ids.slice(0, 500)) delete state.seen[id];
    save();
  }
  function fling(way) {
    const card = $('#deck')?.lastElementChild, c = cards[0];
    if (!c || !card || card.dataset.gone) return;
    card.dataset.gone = 1; settle(c, way);
    card.style.setProperty('--x', way * Math.max(innerWidth, 700) + 'px'); card.style.setProperty('--r', way * 18 + 'deg'); card.classList.add('fly'); card.classList.toggle('yes', way > 0); card.classList.toggle('no', way < 0);
    cards.shift();
    // Re-rank what is waiting, keeping the visible next card in place.
    if (cards.length > 2) { const keep = cards.slice(0, 2), ids = new Set(keep.map((k) => k.id)); cards = [...keep, ...queue().filter((q) => !ids.has(q.id))]; }
    setTimeout(() => { if (!dead) { draw(); more(); } }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
  }
  function grab(card) {
    let from = null, x = 0;
    card.onpointerdown = (e) => { if (e.target.closest('a,button') || e.button) return; from = e.clientX; x = 0; card.setPointerCapture(e.pointerId); card.classList.add('held'); };
    card.onpointermove = (e) => { if (from === null) return; x = e.clientX - from; card.style.setProperty('--x', x + 'px'); card.style.setProperty('--r', x / 24 + 'deg'); card.style.setProperty('--yes', Math.max(0, Math.min(1, x / 96))); card.style.setProperty('--no', Math.max(0, Math.min(1, -x / 96))); };
    const drop = (cancel) => { if (from === null) return; from = null; card.classList.remove('held'); if (!cancel && Math.abs(x) > 96) fling(Math.sign(x)); else for (const k of ['--x', '--r', '--yes', '--no']) card.style.removeProperty(k); };
    card.onpointerup = () => drop(false); card.onpointercancel = () => drop(true);
  }
  function note(text) { newsState = text; const el = $('#feednote'); if (el) el.textContent = newsState; }

  async function loadNews() {
    const key = dayKey() + state.newsSources.join() + state.feeds.join();
    if (!state.newsSources.length && !state.feeds.length) { state.news = null; note('News is off. Turn it on under You.'); return; }
    if (state.news?.key === key) { note(newsCards().length ? 'Today\'s stories are in.' : 'You are up to date on today\'s stories.'); return; }
    if (isLive() === false) { note(''); return; }
    note('Gathering today\'s stories...');
    try {
      const got = await getNews(state.newsSources, state.feeds);
      if (dead) return;
      if (got.items.length) { state.news = { key, items: got.items }; save(); const top = cards[0], fresh = queue(); cards = top ? [top, ...fresh.filter((c) => c.id !== top.id)] : fresh; draw(); }
      note(got.failed.length ? `Could not load: ${got.failed.join(', ')}` : 'Today\'s stories are in.');
    } catch (err) { if (!dead) note('News did not load. ' + err.message); }
  }
  async function more() {
    if (writing || cards.length > 2 || isLive() === false) return;
    const today = dayKey(), used = state.writes?.day === today ? state.writes.n : 0;
    if (used >= DAILY_WRITES) return;
    const tastes = taste(), liked = [...new Set([...state.topics, ...Object.keys(tastes)])].filter((t) => (tastes[t] || 0) > -1).sort((a, b) => (tastes[b] || 0) - (tastes[a] || 0)).slice(0, 5);
    const tag = liked[used % Math.max(1, liked.length)] || 'science';
    writing = true; state.writes = { day: today, n: used + 1 }; save(); if (!cards.length) draw();
    try {
      const { piece } = await generate('topic', { topic: `Something surprising and well established about ${tag}. Do not cover: ${pieces().filter((p) => p.tags.includes(tag)).map((p) => p.title).slice(0, 8).join('; ') || 'nothing yet'}`.slice(0, 200) });
      adopt({ ...piece, tags: [...new Set([tag, ...piece.tags])].slice(0, 5) }, { hidden: true });
      if (!dead) { const ids = new Set(cards.map((c) => c.id)); cards = [...cards, ...queue().filter((c) => !ids.has(c.id))]; }
    } catch (err) { if (!dead) note(err.message); } finally { writing = false; if (!dead) draw(); }
  }
  const keys = (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || !$('#deck')) return; if (e.key === 'ArrowRight') fling(1); if (e.key === 'ArrowLeft') fling(-1); };
  addEventListener('keydown', keys);
  if (state.flags.feed) start(); else choose();
  return { start, leave() { dead = true; removeEventListener('keydown', keys); } };
}
