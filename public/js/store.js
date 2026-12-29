import { SHELF, GO_FIRST, GO_ROUTE } from './shelf.js';

const KEY = 'bitewise.v1';
const fresh = () => ({ read: {}, log: [], ratings: {}, pins: [], made: [], routes: [], missed: [], crumbs: 0, flags: {}, lang: 'en-IN', langs: [], speaker: 'shubh', pace: 1, finds: null, topics: [], interests: {}, seen: {}, feeds: [], newsSources: ['world', 'space'], news: null, writes: null, books: [], marks: [] });

function load() {
  try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return fresh(); }
}
export const state = load();
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage is full or blocked: keep going in memory */ }
}
export function reset() { Object.assign(state, fresh()); save(); }

export const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };

export const pieces = () => [...state.made, ...SHELF, GO_FIRST];
export const onShelf = () => pieces().filter((p) => !p.hidden);
export const pieceById = (id) => pieces().find((p) => p.id === id);
export const routes = () => [...state.routes, GO_ROUTE];
export const eaten = (id) => (state.read[id] || []).length;
export const finished = (p) => eaten(p.id) >= p.bites.length;

export function markRead(piece, index) {
  const done = (state.read[piece.id] ||= []);
  const first = !done.includes(index);
  if (first) { done.push(index); state.crumbs += 5; }
  const today = dayKey();
  if (!state.log.some((l) => l.day === today && l.piece === piece.id && l.bite === index)) state.log.push({ day: today, piece: piece.id, bite: index });
  if (state.log.length > 2000) state.log = state.log.slice(-1500);
  save();
  return first;
}

export function readSince(days) {
  const from = daysAgo(days - 1);
  const seen = new Set();
  return state.log.filter((l) => l.day >= from).reverse().flatMap((l) => {
    const piece = pieceById(l.piece);
    const key = l.piece + ':' + l.bite;
    if (!piece?.bites[l.bite] || seen.has(key)) return [];
    seen.add(key);
    return [{ piece, index: l.bite, bite: piece.bites[l.bite] }];
  });
}

export function streak() {
  const days = new Set(state.log.map((l) => l.day));
  let n = 0;
  for (let i = days.has(dayKey()) ? 0 : 1; days.has(daysAgo(i)); i++) n++;
  return n;
}
export const week = () => Array.from({ length: 7 }, (_, i) => { const day = daysAgo(6 - i); return { day, count: state.log.filter((l) => l.day === day).length }; });

export function togglePin(id, index) {
  const at = state.pins.findIndex((p) => p.piece === id && p.bite === index);
  if (at >= 0) state.pins.splice(at, 1); else state.pins.unshift({ piece: id, bite: index, day: dayKey() });
  save();
  return at < 0;
}
export const isPinned = (id, index) => state.pins.some((p) => p.piece === id && p.bite === index);

export function addMissed(question) {
  if (!state.missed.some((m) => m.q === question.q)) state.missed.push({ ...question, due: daysAgo(-1) });
  state.missed = state.missed.slice(-60);
  save();
}
export function clearMissed(question) { state.missed = state.missed.filter((m) => m.q !== question.q); save(); }
export const dueMissed = () => state.missed.filter((m) => m.due <= dayKey());

// Taste: ratings weigh most, finishing something counts a little.
export function taste() {
  const score = { ...state.interests };
  for (const t of state.topics) score[t] = (score[t] || 0) + 1;
  for (const p of pieces()) {
    const weight = ({ love: 3, good: 1, no: -3 }[state.ratings[p.id]] || 0) + (eaten(p.id) && finished(p) ? 1 : 0);
    if (weight) for (const t of p.tags) score[t] = (score[t] || 0) + weight;
  }
  return score;
}
export function recommend(limit = 3) {
  const score = taste();
  return onShelf().filter((p) => !eaten(p.id)).map((p) => {
    const shared = p.tags.filter((t) => score[t] > 0).sort((a, b) => score[b] - score[a]);
    return { piece: p, points: p.tags.reduce((sum, t) => sum + (score[t] || 0), 0), shared };
  }).filter((r) => r.points > 0 && r.shared.length).sort((a, b) => b.points - a.points).slice(0, limit);
}
export function tasteForAi() {
  const named = (r) => pieces().filter((p) => state.ratings[p.id] === r).map((p) => `${p.title} by ${p.by}`);
  return {
    liked: [...named('love'), ...named('good')], disliked: named('no'), read: pieces().filter((p) => eaten(p.id)).map((p) => p.title),
    tags: Object.entries(taste()).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t]) => t)
  };
}

export const stepDone = (route, i) => { const id = state.flags[`step:${route.id}:${i}`] || route.steps[i].piece; const p = id && pieceById(id); return Boolean(p && finished(p)); };
export const routeDone = (route) => route.steps.every((_, i) => stepDone(route, i));

export function badges() {
  const done = pieces().filter((p) => eaten(p.id) && finished(p)).length;
  return [
    { mark: '1', name: 'First bite', how: 'Read one bite', earned: state.log.length > 0 },
    { mark: '3', name: 'Three in a row', how: 'Read on three days running', earned: streak() >= 3 || Boolean(state.flags.streak3) },
    { mark: '5', name: 'Clean plate', how: 'Finish five pieces', earned: done >= 5 },
    { mark: '*', name: 'Full marks', how: 'Get every quiz question right', earned: Boolean(state.flags.perfect) },
    { mark: 'अ', name: 'Many tongues', how: 'Read or listen in two languages', earned: state.langs.length >= 2 },
    { mark: '"', name: 'In your words', how: 'Score 3 on Say it back', earned: Boolean(state.flags.saidit) },
    ...routes().map((r) => ({ mark: r.title.slice(0, 2), name: r.title, how: 'Finish the ' + r.title + ' route', earned: routeDone(r) }))
  ];
}
