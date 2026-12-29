// Draws books as real extruded shapes in isometric projection, so a bite cuts through the pages and shows them.
// Plan axes: x runs from the top of the cover to the bottom, y runs from the fore edge to the spine, z is up.
const COS = Math.cos(Math.PI / 6);
const at = (x, y, z) => [(x - y) * COS, (x + y) * 0.5 - z];
const fix = (n) => n.toFixed(1);
const poly = (points, fill, extra = '') => `<path d="M${points.map(([a, b]) => fix(a) + ' ' + fix(b)).join('L')}Z" fill="${fill}" ${extra}/>`;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const COVERS = {
  oxblood: ['#8a343a', '#5f2227', '#e6c9a8'], cobalt: ['#35579f', '#223b72', '#cfdcf3'], ochre: ['#c08f35', '#8b6420', '#2a2110'],
  plum: ['#694372', '#472c4e', '#e5cfe6'], moss: ['#73853f', '#4f5d29', '#eef0cf'], clay: ['#b66546', '#83442d', '#f6dccb'],
  ink: ['#343d45', '#20272d', '#cfd8dc'], pine: ['#2f7a63', '#1f5545', '#d2ecdf'], lamp: ['#e3f06a', '#aab83c', '#18261f']
};

const MOTIFS = {
  sun: (w, c) => `<circle cx="${w / 2}" cy="26" r="13" fill="${c}"/><path d="M8 47H${w - 8}M14 52H${w - 14}" stroke="${c}" stroke-width="1.6"/>`,
  grid: (w, c) => [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((k) => `<rect x="${w / 2 - 25 + k * 13}" y="${12 + r * 13}" width="10" height="10" fill="${c}" opacity="${(r * 4 + k * 3) % 5 === 0 ? 1 : 0.32}"/>`)).join(''),
  wave: (w, c) => [18, 28, 38, 48].map((y, i) => `<path d="M8 ${y}q${(w - 16) / 4} -10 ${(w - 16) / 2} 0t${(w - 16) / 2} 0" fill="none" stroke="${c}" stroke-width="2" opacity="${1 - i * 0.2}"/>`).join(''),
  links: (w, c) => { const n = [[14, 14], [w / 2, 20], [w - 14, 13], [20, 46], [w - 22, 48]]; return n.flatMap((a, i) => n.slice(i + 1).map((b) => `<path d="M${a}L${b}" stroke="${c}" stroke-width=".9" opacity=".55"/>`)).join('') + n.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.6" fill="${c}"/>`).join(''); },
  leaf: (w, c) => `<path d="M${w / 2} 54V20" stroke="${c}" stroke-width="1.8"/>` + [0, 72, 144, 216, 288].map((a) => `<ellipse cx="${w / 2}" cy="13" rx="4.6" ry="9" fill="${c}" transform="rotate(${a} ${w / 2} 22)"/>`).join(''),
  curve: (w, c) => `<path d="M12 10V52H${w - 10}" fill="none" stroke="${c}" stroke-width="1.4"/><path d="M12 12C18 40 32 44 ${w - 10} 46" fill="none" stroke="${c}" stroke-width="2.8"/>`,
  bolt: (w, c) => `<path d="M${w / 2 + 6} 8L${w / 2 - 12} 34H${w / 2 - 1}L${w / 2 - 6} 56L${w / 2 + 13} 27H${w / 2 + 2}Z" fill="${c}"/>`,
  peaks: (w, c) => `<path d="M8 54L${w * 0.36} 18L${w * 0.6} 54Z" fill="${c}"/><path d="M${w * 0.42} 54L${w * 0.68} 30L${w - 8} 54Z" fill="${c}" opacity=".5"/>`
};

function outline(w, d, z, eaten, total, inset = 0) {
  const right = w - inset;
  const span = (d * 0.88 - inset) / total;
  const points = [at(0, inset, z), at(right, inset, z)];
  for (let i = 0; i < total; i++) {
    const from = inset + i * span;
    if (total - 1 - i < eaten) {
      const depth = Math.min(span * 0.72, w * 0.2) - inset * 0.6;
      for (let k = 0; k <= 8; k++) {
        const t = (k / 8) * Math.PI;
        points.push(at(right - Math.sin(t) * depth, from + span / 2 - Math.cos(t) * (span / 2), z));
      }
    } else points.push(at(right, from + span, z));
  }
  points.push(at(right, d, z), at(0, d, z));
  return points;
}

function wrap(text, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    if (lines.at(-1) && (lines.at(-1) + ' ' + word).length > max) lines.push(word);
    else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
  }
  if (lines.length > 4) { lines.length = 4; lines[3] += '...'; }
  return lines;
}

export function bookShape({ w = 122, d = 88, h = 22, cover = 'pine', title = '', motif = '', eaten = 0, total = 5, x = 0, y = 0, z = 0, ribbon = false }) {
  const [top, side, mark] = COVERS[cover] || COVERS.pine;
  const out = [];
  const step = 2;
  for (let i = 0; i < 2; i++) out.push(poly(outline(w, d, i * 1.5, eaten, total), side));
  for (let s = 3; s < h - 3; s += step) out.push(poly(outline(w, d, s, eaten, total, 3), Math.round(s / step) % 2 ? '#e9ead9' : '#c5c8b3'));
  out.push(poly([at(0, d, 0), at(w, d, 0), at(w, d, h), at(0, d, h)], side));
  out.push(poly([at(w * 0.12, d, 3), at(w * 0.15, d, 3), at(w * 0.15, d, h - 2), at(w * 0.12, d, h - 2)], mark, 'opacity=".55"'));
  out.push(poly([at(w * 0.84, d, 3), at(w * 0.87, d, 3), at(w * 0.87, d, h - 2), at(w * 0.84, d, h - 2)], mark, 'opacity=".55"'));
  if (ribbon) { const [a, b] = at(w, d * 0.93, h * 0.5); out.push(`<path d="M${fix(a)} ${fix(b)}l5 3v20l-3-3-2 1z" fill="#e3f06a"/>`); }
  for (let i = 2; i >= 0; i--) out.push(poly(outline(w, d, h - i, eaten, total), i ? side : top));
  out.push(poly([at(0, d - 6, h), at(w, d - 6, h), at(w, d - 5, h), at(0, d - 5, h)], side, 'opacity=".6"'));
  const [ox, oy] = at(0, d - 8, h);
  const width = d - 10;
  let face = motif && MOTIFS[motif] ? MOTIFS[motif](width, mark) : '';
  if (title) {
    const size = title.length > 22 ? 8.6 : 10.5;
    face += wrap(title, Math.floor(width / (size * 0.6))).map((l, i) => `<text x="${width / 2}" y="${70 + i * size * 1.12}" text-anchor="middle" font-size="${size}" font-weight="600" fill="${mark}">${esc(l)}</text>`).join('');
  }
  out.push(`<g transform="matrix(${COS.toFixed(3)} -.5 ${COS.toFixed(3)} .5 ${fix(ox)} ${fix(oy)})" class="face">${face}</g>`);
  const [px, py] = at(x, y, z);
  return `<g transform="translate(${fix(px)} ${fix(py)})">${out.join('')}</g>`;
}

export function book(piece, eaten = 0, options = {}) {
  const { w = 122, d = 88, h = 22 } = options;
  const box = [-d * COS - 4, -h - 4, (w + d) * COS + 8, (w + d) * 0.5 + h + 22];
  return `<svg class="book" viewBox="${box.map(fix).join(' ')}" aria-hidden="true"><ellipse cx="${fix((w - d) * COS / 2)}" cy="${fix((w + d) / 4 + 13)}" rx="${fix((w + d) * 0.43)}" ry="${fix((w + d) * 0.23)}" fill="#050c09" opacity=".28"/>${bookShape({ w, d, h, ...piece, eaten, total: piece.bites?.length || 5, ribbon: options.ribbon })}</svg>`;
}

export function slab(state, number) {
  const colors = { done: ['#e3f06a', '#aab83c', '#18261f'], now: ['#e9ead9', '#b9bda6', '#18261f'], later: ['#26463b', '#1a332a', '#9fb5a8'] }[state];
  const w = 62, d = 62, h = state === 'later' ? 8 : 16;
  const [cx, cy] = at(w / 2, d / 2, h);
  return `<svg class="slab" viewBox="-58 -22 116 94" aria-hidden="true">
    ${poly([at(0, d, 0), at(w, d, 0), at(w, d, h), at(0, d, h)], colors[1])}${poly([at(w, 0, 0), at(w, d, 0), at(w, d, h), at(w, 0, h)], colors[1], 'opacity=".78"')}
    ${poly([at(0, 0, h), at(w, 0, h), at(w, d, h), at(0, d, h)], colors[0])}
    <g transform="matrix(${COS.toFixed(3)} -.5 ${COS.toFixed(3)} .5 ${fix(cx)} ${fix(cy)})" fill="${colors[2]}">${state === 'done' ? `<path d="M-13 0l9 9 17-19" fill="none" stroke="${colors[2]}" stroke-width="5"/>` : `<text text-anchor="middle" y="10" font-size="28" font-weight="600">${number}</text>`}</g></svg>`;
}

function crumb(x, y, s, z = 0) {
  const [px, py] = at(x, y, z);
  return `<g transform="translate(${fix(px)} ${fix(py)})">${poly([at(0, s, 0), at(s, s, 0), at(s, s, s), at(0, s, s)], '#a9ad95')}${poly([at(s, 0, 0), at(s, s, 0), at(s, s, s), at(s, 0, s)], '#c5c8b3')}${poly([at(0, 0, s), at(s, 0, s), at(s, s, s), at(0, s, s)], '#f1f2e4')}</g>`;
}

// The hero: a bitten stack of books under a reading lamp.
export function scene(top) {
  return `<svg class="scene" viewBox="-250 -330 500 560" aria-hidden="true">
    <defs>
      <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef7a0" stop-opacity=".36"/><stop offset=".78" stop-color="#eef7a0" stop-opacity="0"/></linearGradient>
      <radialGradient id="pool"><stop offset="0" stop-color="#e3f06a" stop-opacity=".34"/><stop offset="1" stop-color="#e3f06a" stop-opacity="0"/></radialGradient>
      <linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8f9b32"/><stop offset=".45" stop-color="#e3f06a"/><stop offset="1" stop-color="#98a53a"/></linearGradient>
    </defs>
    <ellipse cx="10" cy="118" rx="236" ry="112" fill="url(#pool)"/>
    <ellipse cx="6" cy="128" rx="150" ry="74" fill="#050c09" opacity=".34"/>
    ${bookShape({ x: -96, y: -60, z: 0, w: 196, d: 142, h: 38, cover: 'pine' })}
    ${bookShape({ x: -78, y: -56, z: 38, w: 172, d: 128, h: 26, cover: 'clay', eaten: 1, total: 4 })}
    ${bookShape({ x: -84, y: -44, z: 64, w: 164, d: 116, h: 32, cover: 'cobalt' })}
    ${bookShape({ x: -66, y: -44, z: 96, w: 138, d: 100, h: 28, ...top, eaten: 3, total: 5, ribbon: true })}
    ${crumb(134, 20, 9)}${crumb(120, 62, 6)}${crumb(152, 48, 5)}${crumb(112, 96, 7)}
    <path d="M-64 -214L-196 150Q10 236 216 150L84 -214Z" fill="url(#beam)" class="beam"/>
    <path d="M10 -330V-268" stroke="#c9cdb6" stroke-width="2"/>
    <path d="M-2 -270h24v10h-24z" fill="#c9cdb6"/>
    <path d="M-66 -212C-62 -246 -30 -262 10 -262S82 -246 86 -212Z" fill="url(#shade)"/>
    <path d="M-50 -220C-44 -240 -24 -250 -4 -252" fill="none" stroke="#fbffd8" stroke-width="4" stroke-linecap="round" opacity=".7"/>
    <ellipse cx="10" cy="-212" rx="76" ry="10" fill="#f8ffc4"/>
  </svg>`;
}

// Badges reuse the bite: a seal whose edge is a ring of scallops.
export function seal(label, earned) {
  const points = Array.from({ length: 96 }, (_, i) => { const a = (i / 96) * Math.PI * 2; const r = 40 - Math.abs(Math.sin(a * 6)) * 5; return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r]; });
  return `<svg class="seal" viewBox="0 0 100 100" aria-hidden="true">${poly(points, earned ? '#e3f06a' : 'none', earned ? '' : 'stroke="#6f897c" stroke-width="1.5" stroke-dasharray="4 4"')}<circle cx="50" cy="50" r="28" fill="none" stroke="${earned ? '#18261f' : '#6f897c'}" stroke-width="1.5"/><text x="50" y="59" text-anchor="middle" font-size="26" font-weight="600" fill="${earned ? '#18261f' : '#8ea699'}">${esc(label)}</text></svg>`;
}
