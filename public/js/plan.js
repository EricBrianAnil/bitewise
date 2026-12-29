// Pure rules for reading a whole book a little each day. No browser APIs, so tests can run them.
export const WPM = 220;
export const wordsIn = (text) => (text.trim() ? text.trim().split(/\s+/).length : 0);

export const SIDE = /^(cover|title page|copyright|contents|table of contents|index|bibliography|colophon|imprint|dedication)\b|project gutenberg|license/i;
const MAX_WORDS = 6500;

// Cleans chapters after import: drops empty ones, marks side matter, and splits very long ones.
export function tidy(chapters) {
  const out = [];
  for (const ch of chapters) {
    const paras = ch.paras.filter((p) => p.t.trim());
    if (!paras.length) continue;
    const total = paras.reduce((n, p) => n + wordsIn(p.t), 0);
    const title = (ch.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled part';
    const skip = SIDE.test(title) || total < 25;
    if (total <= MAX_WORDS * 1.3) { out.push({ title, paras, words: total, skip }); continue; }
    const parts = Math.ceil(total / MAX_WORDS), size = total / parts;
    let part = [], count = 0, made = 0;
    for (const p of paras) {
      part.push(p); count += wordsIn(p.t);
      if (count >= size && made < parts - 1) { made++; out.push({ title: `${title}, part ${made}`, paras: part, words: count, skip }); part = []; count = 0; }
    }
    if (part.length) out.push({ title: `${title}, part ${made + 1}`, paras: part, words: count, skip });
  }
  return out;
}

export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 86400000);
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00Z') + n * 86400000).toISOString().slice(0, 10);

// How many words today should hold. A finish date spreads what is left, so a missed day is absorbed by the rest.
export function goalFor(plan, left, today) {
  if (!plan || left <= 0) return 0;
  if (plan.mode === 'date') return Math.ceil(left / Math.max(1, daysBetween(today, plan.finish) + 1));
  return Math.min(left, plan.minutes * WPM);
}
export function finishDay(plan, left, today) {
  if (!plan || left <= 0) return today;
  if (plan.mode === 'date') return plan.finish < today ? today : plan.finish;
  return addDays(today, Math.ceil(left / (plan.minutes * WPM)) - 1);
}

// Walks forward from the first unread paragraph and returns where today's portion ends.
export function portionEnd(chapters, seen, goal) {
  let count = 0, last = null;
  if (goal <= 0) return null;
  for (let c = 0; c < chapters.length; c++) {
    if (chapters[c].skip) continue;
    for (let p = 0; p < chapters[c].paras.length; p++) {
      if (seen[c]?.[p] === '1') continue;
      count += wordsIn(chapters[c].paras[p].t); last = { c, p };
      if (count >= goal) return last;
    }
  }
  return last;
}
export function firstUnread(chapters, seen) {
  for (let c = 0; c < chapters.length; c++) if (!chapters[c].skip) { const n = chapters[c].n ?? chapters[c].paras.length; for (let p = 0; p < n; p++) if (seen[c]?.[p] !== '1') return { c, p }; }
  return null;
}
export const setSeen = (row, p) => row.slice(0, p) + '1' + row.slice(p + 1);

// Splits a paragraph into plain and highlighted runs. Overlapping highlights are joined.
export function runs(text, marks) {
  const edges = [...new Set([0, text.length, ...marks.flatMap((m) => [m.start, m.end])])].filter((n) => n >= 0 && n <= text.length).sort((a, b) => a - b);
  return edges.slice(0, -1).map((from, i) => { const to = edges[i + 1]; return { text: text.slice(from, to), mark: marks.find((m) => m.start <= from && m.end >= to) || null }; }).filter((r) => r.text);
}
