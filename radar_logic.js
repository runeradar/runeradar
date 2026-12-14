// Rune Radar data logic: pure ES module, no fetch. Mirror of radar_logic.py (owner: seat 8c45f3).
// Interface agreed with b2a983:  import { classify } from './radar_logic.js';
//   const flags = classify(index.c, index.cols, { w: index.w, p: index.p, x: index.x, s: index.s } [, imgs]);
//   flags[mint] = { k: 'F'|'S', n, of, prev, gap, n24, links: [{ why, of, n, ref? }] }  (field meanings: radar_logic.py)
// Provisional rows (from v1/activity) may hold null for any field except mint/ticker/t.
// Parity with Python is checked by parity.mjs on the full index (flags must match exactly).

export const REF_CREATORS = 3;
export const REF_WINDOW_H = 72;
export const IMG16_HAMMING = 12; // 16x16 dHash bits of 256; calibrated by eye 12-14 (edited-text variants at 14-22), see BACKTEST.md
export const REF_SITES = ['bitcointalk.org', 'bitcoin.org', 'reddit.com', 'youtube.com', 'youtu.be', 'knowyourmeme.com', 'facebook.com',
  'wikipedia.org', 'github.com', 'medium.com', 'etchy.fun', 'pump.fun', 'dexscreener.com', 'mempool.space',
  'instagram.com', 'tiktok.com', 't.me', 'google.com', 'coingecko.com', 'coinmarketcap.com', 'nytimes.com'];
export const COMMON = new Set(['btc', 'bitcoin', 'satoshi', 'sat', 'sats', 'test', 'rune', 'runes', 'etch', 'etchy', 'pepe', 'doge',
  'cat', 'dog', 'moon', 'pump', 'gm', 'wagmi', 'hodl']);
export const WHY_ORDER = ['x_post', 'x_acct', 'site', 'payee', 'creator', 'name', 'img', 'similar'];

const HOMO = {
  'а': 'a', 'в': 'b', 'е': 'e', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o', 'р': 'p', 'с': 'c', 'т': 't',
  'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'ԁ': 'd', 'ɡ': 'g', 'ο': 'o', 'α': 'a', 'ν': 'v',
  'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x', 'κ': 'k', 'ι': 'i', 'β': 'b', 'ε': 'e', 'η': 'n', 'μ': 'u',
  '₿': 'b', 'ß': 'ss', 'ø': 'o', 'ł': 'l', 'đ': 'd',
};
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '$': 's', '@': 'a' };
const SUFFIX = ['coin', 'token', 'inu', 'ai', 'fun', 'onbtc', 'btc', 'rune', 'sol', 'v2', 'v3', '2', '3'];
const PREFIX = ['the', 'official', 'real', 'baby', 'mini', 'super', 'mr', 'lil', 'og'];
const mapChars = (s, m) => Array.from(s, ch => (ch in m ? m[ch] : ch)).join('');

// Python str.strip() also strips a few separators JS trim() keeps (and vice versa); for tickers this never differed (parity).
export const exact = s => (s || '').trim().toLowerCase();

export function norm(s) {
  if (!s) return '';
  s = mapChars(s.normalize('NFKC').toLowerCase().replace(/ς/g, 'σ'), HOMO);
  return s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]/g, '');
}

export function loose(s) {
  let k = norm((s || '').replace(/\$/g, ''));
  if (!/^\d+$/.test(k)) k = mapChars(k, LEET);
  if (COMMON.has(k)) return k;
  // strip one prefix / one suffix, unless that leaves a common word (BABYBTC is not BTC)
  for (const p of PREFIX) if (k.startsWith(p) && k.length - p.length >= 3 && !COMMON.has(k.slice(p.length))) { k = k.slice(p.length); break; }
  for (const x of SUFFIX) if (k.endsWith(x) && k.length - x.length >= 3 && !COMMON.has(k.slice(0, -x.length))) { k = k.slice(0, -x.length); break; }
  return k;
}

function hd(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

// imgs entries: { d16: 64 hex chars (16x16 dHash), sha: file hash }. The 8x8 hash is not used (false matches).
const sameImg = (a, b) => Boolean(a.sha && a.sha === b.sha) || hd(a.d16, b.d16) <= IMG16_HAMMING;

const at = (tbl, i) => (Number.isInteger(i) && i >= 0 && i < tbl.length ? tbl[i] : null);

export function rowsOf(rows, cols, tables = {}) {
  const W = tables.w || [], P = tables.p || [], X = tables.x || [], S = tables.s || [];
  const out = rows.map(r => {
    const o = {}; cols.forEach((c, i) => { o[c] = r[i]; });
    o._cr = at(W, o.creator); o._payee = at(P, o.payee); o._x = at(X, o.x); o._site = at(S, o.site);
    o.t = o.t || 0;
    return o;
  });
  out.sort((a, b) => a.t - b.t || (a.mint < b.mint ? -1 : a.mint > b.mint ? 1 : 0));
  return out;
}

export const isRefSite = site => REF_SITES.some(d => site === d || site.startsWith(d + '/') || site.endsWith('.' + d) || site.includes('.' + d + '/'));

function keysOf(r) {
  const sim = loose(r.ticker), x = r._x;
  return {
    x_post: x && x.includes('/') ? x : null,
    x_acct: x ? x.split('/')[0] : null,
    site: r._site ?? null,
    payee: r._payee ?? null,
    creator: r._cr ?? null,
    name: exact(r.name) || null,
    similar: sim.length >= 2 ? sim : null,
  };
}

function link(why, hits, t, refwin, cr) {
  const L = { why, of: hits[0].mint, n: hits.length };
  if (why !== 'creator' && why !== 'payee') {
    const used = new Set(hits.filter(e => t - e.t <= refwin).map(e => e._cr)); used.add(cr);
    if (used.size >= REF_CREATORS) L.ref = true;
  }
  return L;
}

export function classify(rows, cols, tables = {}, imgs = {}) {
  const refwin = REF_WINDOW_H * 3600;
  const groups = new Map(), imgList = [], out = {};
  const idx = Object.fromEntries(WHY_ORDER.map(w => [w, new Map()]));
  for (const r of rowsOf(rows, cols, tables)) {
    const m = r.mint, t = r.t, cr = r._cr ?? null;
    const tk = exact(r.ticker);
    if (!groups.has(tk)) groups.set(tk, []);
    const g = groups.get(tk);
    const f = {
      k: g.length ? 'S' : 'F', n: g.length + 1,
      of: g.length ? g[0].mint : null, prev: g.length ? g[g.length - 1].mint : null,
      gap: g.length ? t - g[g.length - 1].t : null,
      n24: 1 + g.filter(e => t - e.t <= 86400).length, links: [],
    };
    const keys = keysOf(r), sim = keys.similar, h = imgs[m] || {};
    for (const why of WHY_ORDER) {
      if (why === 'img') {
        if (h.d16) {
          const hits = imgList.filter(([, eh]) => sameImg(h, eh)).map(([e]) => e);
          if (hits.length) f.links.push(link('img', hits, t, refwin, cr));
        }
        continue;
      }
      const k = keys[why];
      if (k === null) continue;
      let hits = idx[why].get(k) || [];
      if (why === 'creator') hits = hits.filter(e => exact(e.ticker) === tk || (sim && loose(e.ticker) === sim));
      else if (why === 'similar') hits = hits.filter(e => exact(e.ticker) !== tk);
      if (hits.length) {
        const L = link(why, hits, t, refwin, cr);
        if (why === 'site' && isRefSite(k)) L.ref = true;
        f.links.push(L);
      }
    }
    out[m] = f;
    g.push(r);
    if (h.d16) imgList.push([r, h]);
    for (const [why, k] of Object.entries(keys)) {
      if (k === null) continue;
      if (!idx[why].has(k)) idx[why].set(k, []);
      idx[why].get(k).push(r);
    }
  }
  return out;
}
