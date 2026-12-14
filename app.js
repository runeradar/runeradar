import { classify, rowsOf, WHY_ORDER, REF_CREATORS, REF_WINDOW_H } from './radar_logic.js';   // vendored from logic/ (8c45f3), pure
// Rune Radar. Static; reads data/index.json (box-built) + Etchy public v1 (CORS *) + DexScreener (CORS *). No keys, no trackers.
const META = (n) => document.querySelector(`meta[name="${n}"]`)?.content || '';
const DATA = (META('rr-data') || 'data/').replace(/\/?$/, '/');   // set at deploy by tools/build_site.py (e.g. a raw data-branch URL)
const CONFIG = {
  index: DATA + 'index.json',
  radar: DATA + 'radar.json',      // optional box-only facts; page works without it
  etchy: 'https://api.etchy.fun',
  dex: 'https://api.dexscreener.com/tokens/v1/solana/',
  xUrl: META('rr-x') || null,      // project X profile, set at deploy
  pollMs: 8000, indexMs: 180000, dexMs: 30000, recentMs: 120000,
};
// recent.json (newest ~100 coins, full fields, box-pushed every 60 s). Read through the GitHub contents API when the data lives on a
// raw.githubusercontent branch (CORS *, 60 s cache, revalidated by the browser with the ETag); raw file as fallback on 403/429.
const RAWM = DATA.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.*)$/);
CONFIG.recentRaw = DATA + 'recent.json';
CONFIG.recentApi = RAWM ? `https://api.github.com/repos/${RAWM[1]}/${RAWM[2]}/contents/${RAWM[4]}recent.json?ref=${RAWM[3]}` : null;
// Clean URLs: the site root (from <base href>, set at build) + path routes. Old #/ links are rewritten on load.
const BASE = new URL(document.baseURI).pathname.replace(/[^/]*$/, '');
const RESERVED = new Set(['live', 'by', 'about', 'assets', 'data', 't', 'c', 'index.html', '404.html']);
const MINTRE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now() / 1000;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const short = (a, n = 4) => (a && a.length > 2 * n + 1 ? a.slice(0, n) + '…' + a.slice(-n) : a || '');
const ord = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const tkey = (t) => String(t || '').trim().toUpperCase();
// Brand safety: a short, explicit slur list. Matching tickers/names are shown masked, never pictured, and kept off the radar
// and the Most-repeated strip. Data and flags are untouched; the coin stays reachable by CA.
const LEET = { 0: 'o', 1: 'i', 3: 'e', 9: 'g', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i', '|': 'i' };
const SLUR_FULL = [/n+i+g+g+(?:e+r|a|uh|r)/, /f+a+g+o+t/, /t+r+a+n+n+(?:y|ie)/, /r+e+t+a+r+d/, /k+i+k+e/, /c+h+i+n+k/];
const SLUR_TOK = [/^fag(?!i)/, /^spi(?:c|ck|k)s?$/];
function isSlur(t) {
  if (!t) return false;
  const low = String(t).toLowerCase().replace(/[0-9@$!|]/g, (c) => LEET[c] || c);
  const full = low.replace(/[^a-z]/g, '');
  return SLUR_FULL.some((re) => re.test(full)) || low.split(/[^a-z]+/).some((w) => w && SLUR_TOK.some((re) => re.test(w)));
}
const isBad = (r) => r._bad ?? (r._bad = isSlur(r.ticker) || isSlur(r.name));
const maskS = (t) => { t = String(t || ''); return t ? t[0] + '•••' : t; };
const TK = (r) => (isBad(r) ? maskS(r.ticker) : r.ticker);
const NM = (r) => (isBad(r) ? maskS(r.name || r.ticker) : r.name);
const tseg = (T) => { const l = String(T).toLowerCase(); return (RESERVED.has(l) || MINTRE.test(T) || !l ? 't/' : '') + encodeURIComponent(l); };
function coinURL(r) {
  if (!r || isBad(r) || !r.T) return BASE + (r ? r.mint : '');
  const fam = S.byT.get(r.T) || []; const n = fam.indexOf(r) + 1;
  return n ? BASE + tseg(r.T) + '/' + n : BASE + r.mint;
}
const mintURL = (m) => coinURL(S.byMint.get(m)) || BASE + m;
function tickerURL(T) {
  const fam = S.byT.get(T) || [];
  if (fam.some(isBad)) return BASE + (fam[fam.length - 1]?.mint || '');
  return BASE + tseg(T);
}
const walletURL = (w) => BASE + 'by/' + w;
function ago(t, full) {
  const s = Math.max(0, now() - t);
  if (s < 60) return Math.floor(s) + 's';
  if (s < 3600) return Math.floor(s / 60) + 'm';
  if (s < 86400) return Math.floor(s / 3600) + 'h' + (full ? ' ' + Math.floor((s % 3600) / 60) + 'm' : '');
  return Math.floor(s / 86400) + 'd';
}
function span(sec) {
  sec = Math.abs(sec);
  if (sec < 60) return Math.round(sec) + 's';
  if (sec < 3600) return Math.round(sec / 60) + ' min';
  if (sec < 86400) return (sec / 3600).toFixed(sec < 36000 ? 1 : 0).replace('.0', '') + ' h';
  return Math.round(sec / 86400) + ' d';
}
const usd = (v) => (v == null || !isFinite(v) ? '–' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k' : '$' + Math.round(v));
const utc = (t) => new Date(t * 1000).toISOString().slice(5, 16).replace('T', ' ') + 'Z';

// ---------------------------------------------------------------- data model
const S = { rows: [], byMint: new Map(), byT: new Map(), byW: new Map(), byP: new Map(), byX: new Map(), bySite: new Map(),
  tables: { w: [], p: [], x: [], s: [] }, cols: [], raw: [], flags: {}, builtAt: null, live: new Map(), trades: new Map(), paid: [], seenAct: new Set(), firstLoad: true, radar: null };

function rowFrom(cols, r, tb) {
  const o = {}; cols.forEach((c, i) => (o[c] = r[i]));
  o.creatorW = o.creator >= 0 ? tb.w[o.creator] : null;
  o.payeeA = o.payee >= 0 ? tb.p[o.payee] : null;
  o.xk = o.x >= 0 ? tb.x[o.x] : null;
  o.sk = o.site >= 0 ? tb.s[o.site] : null;
  o.T = tkey(o.ticker);
  return o;
}
function push(map, k, r) { if (k == null || k === '') return; let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(r); }
function reindex() {
  S.rows.sort((a, b) => a.t - b.t || (a.mint < b.mint ? -1 : 1));
  for (const m of [S.byT, S.byW, S.byP, S.byX, S.bySite]) m.clear();
  S.byMint.clear();
  for (const r of S.rows) {
    S.byMint.set(r.mint, r);
    push(S.byT, r.T, r);
    push(S.byW, r.creatorW, r);
    if (r.fee === 'B' || r.fee === 'W' || r.fee === 'M') push(S.byP, r.payeeA, r);
    push(S.byX, r.xk, r);
    push(S.bySite, r.sk, r);
  }
}
function ingest(doc) {
  const tb = { w: doc.w, p: doc.p, x: doc.x, s: doc.s };
  const prov = S.rows.filter((r) => r.prov && !doc.c.some((c) => c[0] === r.mint));
  S.rows = doc.c.map((r) => rowFrom(doc.cols, r, tb)).concat(prov);
  S.cols = doc.cols; S.raw = doc.c.concat(prov.map(rawOf));
  S.tables = tb; S.builtAt = doc.builtAt; S.btcUsd = doc.btcUsd;
  S.tix = null;
  reindex(); reflag();
  if (S.recentDoc) mergeRecent(S.recentDoc, !(S.recentDoc.builtAt > doc.builtAt));
}
function addProvisional(it) {
  const c = it.coin; if (!c || S.byMint.has(c.mint)) return null;
  const img = c.imageUrl || '';
  const r = { mint: c.mint, ticker: c.ticker, name: c.name, t: Date.parse(it.at) / 1000, creator: -1, fee: null, payee: -1, venue: '?', mcap: 0, peak: 0, grad: 0, prog: 0,
    x: -1, site: -1, img: img.startsWith('/api/launch/') ? img.slice(12, -18) : img, status: 0, thumb: 0, prov: true, creatorW: null, payeeA: null, xk: null, sk: null, T: tkey(c.ticker) };
  S.rows.push(r); S.raw.push(rawOf(r)); reindex(); reflag();
  return r;
}

function rawOf(r) { return S.cols.map((c) => (c === 'creator' || c === 'payee' || c === 'x' || c === 'site') ? null : r[c] ?? null); }
// Picture links from 8c45f3's calibrated groups (radar.json imgGroups). Same rule as radar_logic link():
// each later member links to the earliest; ref when >= REF_CREATORS distinct creators within REF_WINDOW_H.
// Done here in one pass because classify's pairwise 16x16 compare costs ~4 s on the full index.
function addImgLinks(flags) {
  if (!S.imgGroupOf) return;
  const seen = new Map(); const win = REF_WINDOW_H * 3600; const pos = WHY_ORDER.indexOf('img');
  for (const r of rowsOf(S.raw, S.cols, S.tables)) {
    const g = S.imgGroupOf.get(r.mint); if (g == null) continue;
    const prev = seen.get(g) || []; const f = flags[r.mint];
    if (prev.length && f) {
      const L = { why: 'img', of: prev[0].mint, n: prev.length };
      const used = new Set(prev.filter((e) => r.t - e.t <= win).map((e) => e._cr)); used.add(r._cr ?? null);
      if (used.size >= REF_CREATORS) L.ref = true;
      const at = f.links.findIndex((l) => WHY_ORDER.indexOf(l.why) > pos);
      if (at < 0) f.links.push(L); else f.links.splice(at, 0, L);
    }
    prev.push(r); seen.set(g, prev);
  }
}
function reflag() { try { S.flags = classify(S.raw, S.cols, S.tables); addImgLinks(S.flags); } catch (e) { S.flags = {}; } }

// ---------------------------------------------------------------- facts per coin (codes -> labels at render time)
function facts(r) {
  const fl = S.flags[r.mint];
  const fam = S.byT.get(r.T) || [r];
  if (fl) {
    const cl = r.creatorW ? S.byW.get(r.creatorW) || [] : [];
    const links = (fl.links || []).map((l) => ({ why: l.why, n: l.n, of: S.byMint.get(l.of), ref: !!l.ref, earlier: l.n }));
    return { fam, n: fl.n, first: S.byMint.get(fl.of) || fam[0], prev: S.byMint.get(fl.prev), gap: fl.gap, n24: fl.n24, links,
      creatorN: cl.length, creatorGrad: cl.filter((x) => x.grad).length, creatorBest: cl.reduce((m, x) => Math.max(m, x.peak || 0), 0) };
  }
  const n = fam.indexOf(r) + 1;
  const first = fam[0];
  const prev = n > 1 ? fam[n - 2] : null;
  const n24 = fam.filter((x) => x.t <= r.t && r.t - x.t < 86400).length;
  const links = [];
  const add = (why, map, key) => { if (!key) return; const a = (map.get(key) || []).filter((x) => x !== r); if (!a.length) return; const earlier = a.filter((x) => x.t < r.t); links.push({ why, n: a.length, of: earlier[0] || a[0], earlier: earlier.length }); };
  if (r.xk && r.xk.includes('/')) add('xpost', S.byX, r.xk);
  else add('xacct', S.byX, r.xk);
  add('site', S.bySite, r.sk);
  if (r.fee === 'B' || r.fee === 'W' || r.fee === 'M') add('payee', S.byP, r.payeeA);
  const cl = r.creatorW ? S.byW.get(r.creatorW) || [] : [];
  return { fam, n, first, prev, n24, links, creatorN: cl.length, creatorGrad: cl.filter((x) => x.grad).length, creatorBest: cl.reduce((m, x) => Math.max(m, x.peak || 0), 0) };
}
const FEE = { H: 'Fees → holders', C: 'Fees → creator', B: 'Fees → BTC address', W: 'Fees → a wallet', S: 'Fees → creator wallet', G: 'Fees → GitHub', M: 'Fees → split' };
const LINK = { xpost: 'Same X post', xacct: 'Same X account', site: 'Same website', payee: 'Same fee address',
  x_post: 'Same X post', x_acct: 'Same X account', creator: 'Same creator', name: 'Same name', img: 'Same picture', similar: 'Similar ticker' };
function img(r) {
  if (isBad(r)) return null;
  if (r.thumb) return DATA + 't/' + r.mint + '.webp';
  if (!r.img) return null;
  return r.img.startsWith('/') ? CONFIG.etchy + r.img : CONFIG.etchy + '/api/launch/' + r.img + '/image?view=square';
}
function bigImg(r) {
  if (isBad(r)) return null;
  if (r.img) return r.img.startsWith('/') ? CONFIG.etchy + r.img : CONFIG.etchy + '/api/launch/' + r.img + '/image?view=square';
  return img(r);
}
function thumbHTML(r, cls = 'thumb') {
  const u = img(r);
  return u ? `<div class="${cls}"><img src="${esc(u)}" alt="" loading="lazy" decoding="async" onerror="this.remove()"></div>`
    : `<div class="${cls} ph">${esc((TK(r) || '?').slice(0, 2))}</div>`;
}
const mcOf = (r) => S.live.get(r.mint)?.mc ?? (r.mcap || null);

// ---------------------------------------------------------------- feed
let FILTER = 'all';
const FEED_MAX = 50;
const isFirst = (r) => (S.byT.get(r.T) || [])[0] === r;
// ONE pill per coin: First $X (green) or Same ticker · nth (orange)
function pill(r, f, big) {
  if (f.n === 1 || !f.n) return `<span class="pill first${big ? ' big' : ''}" title="No earlier Etchy launch with this exact ticker">First${big ? ' $' + esc(TK(r)) : ''}</span>`;
  return `<span class="pill same${big ? ' big' : ''}" title="${f.n - 1} earlier Etchy launch${f.n > 2 ? 'es' : ''} with ticker $${esc(TK(r))}; first ${utc(f.first.t)}"><span class="pl">Same ticker</span><span class="ps">Same</span>&nbsp;·&nbsp;${ord(f.n)}</span>`;
}
function greyLine(r, f) {
  const bits = [];
  if (f.n > 1) bits.push(`first one ${span(r.t - f.first.t)} before`);
  else if (r.name && tkey(r.name) !== r.T) bits.push(esc(NM(r)));
  if (!r.prov && f.creatorN > 1) bits.push(`creator's ${ord(f.creatorN)} launch`);
  const l = f.links.find((x) => !x.ref && x.why !== 'similar');
  if (l) bits.push(`${LINK[l.why].toLowerCase()} as ${l.n} earlier`);
  return bits.join(' · ');
}
function rowHTML(r) {
  const f = facts(r);
  return `<a class="frow" href="${esc(coinURL(r))}" data-m="${esc(r.mint)}">
    ${thumbHTML(r, 'pf')}
    <div class="fx"><div class="tk">$${esc(TK(r))}</div><div class="nm">${greyLine(r, f)}</div></div>
    <div class="fp">${pill(r, f)}</div>
    <div class="fm mono">${mcOf(r) ? usd(mcOf(r)) : '<small>new</small>'}</div>
    <div class="fa mono" data-t="${r.t}">${ago(r.t)}</div>
  </a>`;
}
function feedRows(max = FEED_MAX) {
  let a = S.rows.slice(-400).reverse();
  if (FILTER === 'first') a = a.filter(isFirst);
  else if (FILTER === 'same') a = a.filter((r) => !isFirst(r));
  return a.slice(0, max);
}
function hotN(m) {
  const L = S.live.get(m); const dex = L ? (L.m5 || 0) * 3 + (L.h1 || 0) / 4 : 0;
  const a = S.trades.get(m); let feed = 0; if (a) { const c = now() - 600; while (a.length && a[0] < c) a.shift(); feed = a.length; }
  return Math.round(dex + feed);
}
function renderFeed(fresh = new Set()) {
  for (const [id, max] of [['#feed', 8], ['#feedall', FEED_MAX]]) {
    const el = $(id); if (!el || el.closest('main').hidden) continue;
    const rows = feedRows(max);
    el.innerHTML = rows.length ? rows.map(rowHTML).join('') : '<div class="empty">Nothing yet</div>';
    if (fresh.size) for (const c of $$('.frow', el)) if (fresh.has(c.dataset.m)) c.classList.add('in');
  }
  $('#upd').textContent = S.builtAt ? `${S.rows.length.toLocaleString('en-US')} launches indexed · index ${ago(Date.parse(S.builtAt) / 1000)} ago` : '';
  renderLatest(fresh);
}
function renderLatest(fresh = new Set()) {
  const el = $('#latest'); if (!el) return;
  const rows = S.rows.slice(-8).reverse();
  if (!rows.length) return;
  el.innerHTML = rows.map((r) => { const f = facts(r); return `<a class="lrow${fresh.has(r.mint) ? ' in' : ''}" href="${esc(coinURL(r))}">
    <span class="la mono" data-t="${r.t}">${ago(r.t)}</span>${thumbHTML(r, 'pf sm')}<span class="lt">$${esc(TK(r))}</span>${pill(r, f)}<span class="lm mono">${usd(mcOf(r))}</span></a>`; }).join('');
}
function renderStats() {
  const t = now();
  const h1 = S.rows.filter((r) => t - r.t < 3600).length;
  const d = S.rows.filter((r) => t - r.t < 86400);
  const firsts = d.filter(isFirst).length;
  $('#s1').textContent = h1; $('#s2').textContent = firsts; $('#s3').textContent = d.length - firsts;
  const cnt = new Map();
  for (const r of d) cnt.set(r.T, (cnt.get(r.T) || 0) + 1);
  const top = [...cnt].filter(([T, n]) => n >= 2 && !(S.byT.get(T) || []).some(isBad)).sort((a, b) => b[1] - a[1]).slice(0, 20);
  $('#hot').innerHTML = top.map(([T, n]) => { const r = (S.byT.get(T) || []).slice(-1)[0]; return `<a class="hchip" href="${esc(tickerURL(T))}">${r ? thumbHTML(r, 'pf sm') : ''}<span>$${esc(r ? TK(r) : T)}</span><b class="mono">×${n}</b></a>`; }).join('') || '<span class="empty">–</span>';
}

// ---------------------------------------------------------------- radar scope
const RAD = { maxAge: 6 * 3600, base: 30 };
const ringPct = (age) => 15 + rOf(age) * 31;   // percent of the box from the centre
const rOf = (age) => Math.min(1, Math.log(1 + Math.max(age, 0) / RAD.base) / Math.log(1 + RAD.maxAge / RAD.base));
function hashA(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) / 4294967296) * Math.PI * 2; }
let sweep = 0, cvW = 0;
function drawScope(ts) {
  const w0 = $('#scope').clientWidth;
  if (w0 >= 8) { try { drawFrame(ts); } catch (e) { cvW = 0; } }
  if ((w0 < 8 || !RM) && !document.hidden && !$('#home').hidden) requestAnimationFrame(drawScope);
}
function drawFrame(ts) {
  const cv = $('#cv'), box = $('#scope');
  const w = box.clientWidth; const dpr = Math.min(2, devicePixelRatio || 1);
  if (cvW !== w) { cv.width = cv.height = Math.round(w * dpr); cvW = w; placeRings(); }
  const g = cv.getContext('2d'); const W = cv.width, R = W / 2 - 2 * dpr, c = W / 2;
  g.clearRect(0, 0, W, W);
  const bg = g.createRadialGradient(c, c, 0, c, c, R);
  bg.addColorStop(0, '#16120c'); bg.addColorStop(1, '#0c0c0e');
  g.fillStyle = bg; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,181,71,.16)'; g.lineWidth = dpr;
  for (const a of [600, 3600, 21600]) { g.beginPath(); g.arc(c, c, R * ringPct(a) / 50, 0, 7); g.stroke(); }
  g.strokeStyle = 'rgba(255,181,71,.10)'; g.beginPath(); g.arc(c, c, R * 15 / 50, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(255,181,71,.07)';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * R, c + Math.sin(a) * R); g.stroke(); }
  if (!RM) {
    sweep = ((ts || 0) / 6000) * Math.PI * 2;
    const grad = g.createConicGradient ? g.createConicGradient(sweep - 1.2, c, c) : null;
    if (grad) {
      grad.addColorStop(0, 'rgba(255,181,71,0)'); grad.addColorStop(0.19, 'rgba(255,181,71,.30)'); grad.addColorStop(0.191, 'rgba(255,181,71,0)'); grad.addColorStop(1, 'rgba(255,181,71,0)');
      g.fillStyle = grad; g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, sweep - 1.2, sweep); g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(255,200,110,.95)'; g.lineWidth = 2 * dpr; g.shadowColor = 'rgba(247,147,26,.8)'; g.shadowBlur = 10 * dpr; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(sweep) * R, c + Math.sin(sweep) * R); g.stroke();
  }
  g.shadowBlur = 0; g.strokeStyle = 'rgba(255,181,71,.35)'; g.lineWidth = 1.5 * dpr; g.beginPath(); g.arc(c, c, R, 0, 7); g.stroke();
}
function placeRings() {
  const box = $('#scope');
  $$('.ringlbl', box).forEach((e) => e.remove());
  for (const [a, l] of []) {
    const e = document.createElement('div'); e.className = 'ringlbl';
    e.style.left = '50%'; e.style.top = 50 + ringPct(a) + '%'; e.textContent = l; box.appendChild(e);
  }
}
function renderBlips(fresh = new Set()) {
  const t = now(); const el = $('#blips');
  const recent = S.rows.filter((r) => t - r.t < RAD.maxAge);
  $('#cnt').textContent = recent.length;
  let rows = recent.filter((r) => !isBad(r)).slice(-36);
  const W = el.clientWidth || 400;
  const mtier = (r) => { const m = mcOf(r) || 0; return m >= 20000 ? 0 : m >= 5000 ? 1 : 2; };
  const PX = W < 420 ? [34, 28, 22] : [44, 36, 28];
  let P = rows.map((r) => { const a = hashA(r.T), rr = ringPct(t - r.t); return { r, x: 50 + rr * Math.cos(a), y: 50 + rr * Math.sin(a), sz: mtier(r) }; });
  const rad = (p) => (PX[p.sz] / 2 + 2) / W * 100;
  const relax = () => { for (let it = 0; it < 80; it++) {
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j]; const dx = b.x - a.x, dy = b.y - a.y, min = rad(a) + rad(b);   // square boxes must not touch
      if (Math.abs(dx) < min && Math.abs(dy) < min) {
        if (Math.abs(dx) >= Math.abs(dy)) { const k = (min - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1) || 0.05; a.x -= k; b.x += k; }
        else { const k = (min - Math.abs(dy)) / 2 * (dy >= 0 ? 1 : -1) || 0.05; a.y -= k; b.y += k; }
      }
    }
    for (const p of P) { const dx = p.x - 50, dy = p.y - 50, d = Math.hypot(dx, dy) || 0.01, lo = 13 + rad(p), hi = 49 - rad(p); if (d < lo) { p.x = 50 + dx / d * lo; p.y = 50 + dy / d * lo; } if (d > hi) { p.x = 50 + dx / d * hi; p.y = 50 + dy / d * hi; } }
  } };
  relax();
  for (let guard = 0; guard < 40; guard++) {   // drop the smallest (then oldest) of any pair still overlapping
    let drop = null;
    for (let i = 0; i < P.length && !drop; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; if (Math.abs(b.x - a.x) < rad(a) + rad(b) - 0.02 && Math.abs(b.y - a.y) < rad(a) + rad(b) - 0.02) { drop = a.sz !== b.sz ? (a.sz > b.sz ? a : b) : (a.r.t < b.r.t ? a : b); break; } }
    if (!drop) break; P = P.filter((p) => p !== drop); relax();
  }
  rows = P.map((p) => p.r);
  const keep = new Set(rows.map((r) => r.mint));
  for (const b of $$('.blip', el)) if (!keep.has(b.dataset.m)) b.remove();
  for (const p of P) {
    const r = p.r;
    let b = el.querySelector(`[data-m="${r.mint}"]`);
    const same = (S.byT.get(r.T) || [])[0] !== r;
    if (!b) {
      b = document.createElement('a'); b.className = 'blip' + (same ? ' s' : ''); b.dataset.m = r.mint; b.href = coinURL(r);
      const u = img(r);
      b.innerHTML = `<span class="ini">${esc((TK(r) || '?').slice(0, 2).toUpperCase())}</span>${u ? `<img src="${esc(u)}" alt="" decoding="async" onerror="this.remove()">` : ''}<span class="tip">$${esc(TK(r))} · ${same ? 'same ticker' : 'first'} · ${ago(r.t)}</span>`;
      b.setAttribute('aria-label', `$${TK(r)}, ${same ? 'same ticker' : 'first'}`);
      if (fresh.has(r.mint)) b.classList.add('new');
      el.appendChild(b);
    }
    b.classList.toggle('mid', p.sz === 1); b.classList.toggle('old', p.sz === 2); b.dataset.sz = p.sz; const px = PX[p.sz]; b.style.width = b.style.height = px + 'px'; b.style.margin = `${-px / 2}px 0 0 ${-px / 2}px`;
    b.style.left = p.x + '%'; b.style.top = p.y + '%';
    b.classList.toggle('new2', t - r.t < 600);
  }
}

// ---------------------------------------------------------------- BTC paid strip
let runX = 0, runW = 0;
function renderPaid() {
  const run = $('#run'); if (!run) return;
  const items = S.paid.slice(0, 12);
  if (!items.length) { run.innerHTML = '<span>Waiting for the next Bitcoin payout…</span>'; return; }
  const h = items.map((p) => `<span><b class="o">₿ ${(p.sats / 1e8).toFixed(4)}</b> to <b>${p.addresses}</b> holders · ${ago(p.t)} ago</span>`).join('');
  run.innerHTML = h + h; runW = run.scrollWidth / 2;
}
function tickRun() { if (RM || !$('#run')) return; runX -= 0.4; if (-runX > runW) runX = 0; $('#run').style.transform = `translateX(${runX}px)`; if (!document.hidden) requestAnimationFrame(tickRun); }

// ---------------------------------------------------------------- live polling
let audio = null;
function ping(first) {
  if (localStorage.getItem('rr:snd') !== '1') return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(first ? 1320 : 880, audio.currentTime); o.frequency.exponentialRampToValueAtTime(first ? 1760 : 660, audio.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.35);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.4);
  } catch (e) { /* no audio */ }
}
let liveOK = false;
let pollDelay = 0;
async function pollLoop() {
  if (!document.hidden) await poll();
  setTimeout(pollLoop, document.hidden ? CONFIG.pollMs : pollDelay || CONFIG.pollMs);
}
async function poll() {
  try {
    const res = await fetch(CONFIG.etchy + '/api/v1/activity', { cache: 'no-store' });
    if (!res.ok) { const ra = +res.headers.get('Retry-After') || 0; pollDelay = Math.min(60000, Math.max(2 * (pollDelay || CONFIG.pollMs), ra * 1000)); liveOK = false; setLive(false); return; }
    const d = await res.json();
    const fresh = new Set(); let paidNew = false; let added = false;
    for (const it of [...d.items].reverse()) {
      const key = it.kind + (it.solanaSignature || it.btcTxid || '') + (it.coin?.mint || '') + it.at;
      if (S.seenAct.has(key)) continue; S.seenAct.add(key);
      if (it.kind === 'LAUNCH') { const r = addProvisional(it); if (r) added = true; if (r && !S.firstLoad) { fresh.add(r.mint); ping((S.byT.get(r.T) || [])[0] === r); } }
      else if (it.kind === 'TRADE' && it.coin) { push(S.trades, it.coin.mint, Date.parse(it.at) / 1000); }
      else if (it.kind === 'BTC_PAID') { S.paid.unshift({ sats: +it.sats, usd: it.usd, addresses: it.addresses, t: Date.parse(it.at) / 1000, tx: it.btcTxid }); paidNew = true; }
    }
    S.paid.sort((a, b) => b.t - a.t);
    S.firstLoad = false; liveOK = true; setLive(true); pollDelay = 0;
    if (!$('#home').hidden) { renderFeed(fresh); renderBlips(fresh); renderStats(); } else if (!$('#livepage').hidden) renderFeed(fresh); else if (added) refreshPage();
    if (paidNew) renderPaid();
  } catch (e) { liveOK = false; setLive(false); pollDelay = Math.min(60000, 2 * (pollDelay || CONFIG.pollMs)); }
}
function setLive(ok) { $('#live').classList.toggle('off', !ok); $('#livetxt').textContent = ok ? 'Live on Etchy' : 'Reconnecting…'; const t = $('#livetag'); if (t) { t.textContent = ok ? 'Live' : 'Reconnecting'; t.classList.toggle('off', !ok); } }
async function pollDex() {
  const t = now();
  const want = S.rows.filter((r) => t - r.t < 86400).slice(-90).map((r) => r.mint);
  for (let i = 0; i < want.length; i += 30) {
    try {
      const a = await (await fetch(CONFIG.dex + want.slice(i, i + 30).join(','))).json();
      for (const p of a || []) { const m = p.baseToken?.address; if (!m) continue; const mc = p.marketCap || p.fdv; const cur = S.live.get(m); if (!cur || (p.liquidity?.usd || 0) >= (cur.liq || 0)) S.live.set(m, { mc, liq: p.liquidity?.usd || 0, vol: p.volume?.h24, m5: (p.txns?.m5?.buys || 0) + (p.txns?.m5?.sells || 0), h1: (p.txns?.h1?.buys || 0) + (p.txns?.h1?.sells || 0), v5: p.volume?.m5 || 0 }); }
    } catch (e) { /* optional source */ }
  }
}
async function loadStats() {
  try { const d = await (await fetch(CONFIG.etchy + '/api/v1/stats')).json(); const p = d.btcPaid; if (p && $('#paidtot')) $('#paidtot').textContent = '₿' + (Number(p.sats) / 1e8).toFixed(2); } catch (e) { /* optional */ }
}
const sentOf = (r) => { const v = S.radar?.btcPaid?.perMint?.[r.mint]; return typeof v === 'number' && v > 0 ? v : null; };
async function loadRadar() {
  try { const r = await fetch(CONFIG.radar, { cache: 'no-cache' }); if (r.ok) { const d = await r.json(); if (d && d.v === 1) { S.radar = d; S.imgGroupOf = new Map(); (d.imgGroups || []).forEach((g, i) => { for (const m of g) S.imgGroupOf.set(m, i); }); reflag(); route(); } } } catch (e) { /* optional */ }
}
// Merge a recent.json doc (same format as index.json) by mint: it overrides index rows (when newer than the index) and
// upgrades provisional rows in place. Table refs (creator/payee/x/site) are re-interned into the index tables.
const TREF = { creator: 'w', payee: 'p', x: 'x', site: 's' };
function intern(t, v) {
  const tix = S.tix || (S.tix = {}); const m = tix[t] || (tix[t] = new Map(S.tables[t].map((x, i) => [x, i])));
  let i = m.get(v); if (i == null) { i = S.tables[t].length; S.tables[t].push(v); m.set(v, i); } return i;
}
function mergeRecent(doc, onlyMissing) {
  if (!doc || !Array.isArray(doc.c) || !doc.cols || !S.cols.length) return 0;
  const ci = Object.fromEntries(doc.cols.map((c, i) => [c, i]));
  if (ci.mint == null) return 0;
  const got = new Map();
  for (const row of doc.c) {
    const m = row[ci.mint]; const cur = S.byMint.get(m);
    if (onlyMissing && cur && !cur.prov) continue;
    const raw = S.cols.map((c) => {
      const v = ci[c] == null ? null : row[ci[c]];
      if (TREF[c]) return v != null && v >= 0 && doc[TREF[c]] ? intern(TREF[c], doc[TREF[c]][v]) : -1;
      return v;
    });
    got.set(m, raw);
  }
  if (!got.size) return 0;
  const mi = S.cols.indexOf('mint');
  S.raw = S.raw.filter((x) => !got.has(x[mi])).concat([...got.values()]);
  S.rows = S.rows.filter((r) => !got.has(r.mint)).concat([...got.values()].map((x) => Object.assign(rowFrom(S.cols, x, S.tables), { rec: true })));
  reindex(); reflag();
  return got.size;
}
let recentFallbackUntil = 0, recentSeen = '';
// GitHub allows 60 API calls/h per IP, 304s included. One browser makes at most one API call per 110 s, whatever the
// number of tabs or reloads: the tab that calls stores the body in localStorage, other tabs take it from there (and get it
// at once through the storage event). None until the reset once it is low (< 10 left) or refused; then the raw file.
const LS = (k, v) => { try { if (v === undefined) return +localStorage.getItem(k) || 0; localStorage.setItem(k, String(v)); } catch (e) { return 0; } };
function applyRecent(doc) {
  if (!doc || !Array.isArray(doc.c)) return false;
  const key = (doc.builtAt || '') + ':' + doc.c.length;
  if (key === recentSeen) return false;
  recentSeen = key; S.recentDoc = doc;
  return mergeRecent(doc, S.builtAt && doc.builtAt && doc.builtAt < S.builtAt) > 0;
}
function sharedRecent(maxAge) {
  try { if (Date.now() - LS('rr_recent_at') < maxAge) return JSON.parse(localStorage.getItem('rr_recent_body')); } catch (e) { /* none */ }
  return null;
}
async function loadRecent() {
  if (document.hidden && recentSeen) return false;
  try {
    const t0 = Date.now();
    if (CONFIG.recentApi && t0 > Math.max(recentFallbackUntil, LS('rr_api_until')) && t0 - LS('rr_api_last') >= 110000) {
      LS('rr_api_last', t0);
      const res = await fetch(CONFIG.recentApi, { cache: 'no-cache', headers: { Accept: 'application/vnd.github.raw' } });
      const left = res.headers.get('X-RateLimit-Remaining'), reset = +res.headers.get('X-RateLimit-Reset') || 0;
      const until = reset ? reset * 1000 : Date.now() + 1800000;
      if (res.status === 403 || res.status === 429) { recentFallbackUntil = until; LS('rr_api_until', until); }
      else {
        if (left != null && +left < 10) { recentFallbackUntil = until; LS('rr_api_until', until); }
        if (!res.ok) return false;         // 404 until the box ships it: fine
        const txt = await res.text(); const doc = JSON.parse(txt);
        try { localStorage.setItem('rr_recent_body', txt); LS('rr_recent_at', Date.now()); } catch (e) { /* quota: this tab only */ }
        return applyRecent(doc);
      }
    }
    const sh = sharedRecent(240000);     // another tab's fetch, under 4 min old
    if (sh) return applyRecent(sh);
    const u = new URL(CONFIG.recentRaw, document.baseURI); u.searchParams.set('t', Math.floor(now() / 60));
    const res = await fetch(u);
    if (!res.ok) return false;
    return applyRecent(await res.json());
  } catch (e) { return false; }
}
// B3: a coin page fetches its own Dex pair at once (any age).
async function dexOne(m) {
  try {
    const a = await (await fetch(CONFIG.dex + m)).json();
    let best = null; for (const p of a || []) if (p.baseToken?.address === m && (!best || (p.liquidity?.usd || 0) >= (best.liquidity?.usd || 0))) best = p;
    if (!best) return;
    S.live.set(m, { mc: best.marketCap || best.fdv, liq: best.liquidity?.usd || 0, vol: best.volume?.h24, m5: (best.txns?.m5?.buys || 0) + (best.txns?.m5?.sells || 0), h1: (best.txns?.h1?.buys || 0) + (best.txns?.h1?.sells || 0), v5: best.volume?.m5 || 0 });
    const R = parse(); if (R.kind === 'c' && R.arg === m) refreshPage();
  } catch (e) { /* optional source */ }
}
async function loadIndex(bust) {
  const u = new URL(CONFIG.index, document.baseURI); if (bust) u.searchParams.set('t', Math.floor(now() / 60));
  const doc = await (await fetch(u)).json();
  ingest(doc);
  $('#built').textContent = 'index ' + doc.builtAt.slice(11, 16) + 'Z';
}

// ---------------------------------------------------------------- coin / ticker / creator pages
function famItem(x, i, fam, me) {
  return `<li class="${x === me ? 'me' : ''}"><a class="cov" href="${esc(coinURL(x))}" aria-label="$${esc(TK(x))} ${ord(i + 1)}"></a>
    <span class="dot" style="${img(x) ? `background-image:url('${esc(img(x))}')` : ''}"></span>
    <div><div class="l1">${ord(i + 1)} · <span title="Coin name">${esc(NM(x) || TK(x))}</span>${x === me ? ' · this one' : ''}</div><div class="l2">${utc(x.t)}${i ? ' · +' + span(x.t - fam[0].t) : ''}</div></div>
    <div class="r mono">${x.grad ? '<small>graduated</small>' : mcOf(x) ? usd(mcOf(x)) : '<small>new</small>'}</div></li>`;
}
function famList(fam, me, cap = 30) {
  if (fam.length <= cap) return `<ol class="fam">${fam.map((x, i) => famItem(x, i, fam, me)).join('')}</ol>`;
  const head = 4, mi = fam.indexOf(me);
  let tailStart = fam.length - (cap - head);
  if (mi >= 0 && mi < tailStart) tailStart = Math.max(head, mi - Math.floor((cap - head) / 2));
  const tailEnd = Math.min(fam.length, tailStart + (cap - head));
  const gap1 = tailStart - head, gap2 = fam.length - tailEnd;
  return `<ol class="fam">${fam.slice(0, head).map((x, i) => famItem(x, i, fam, me)).join('')}${gap1 > 0 ? `<li class="gap"><span></span><div class="l2">${gap1} more</div></li>` : ''}${fam.slice(tailStart, tailEnd).map((x, j) => famItem(x, tailStart + j, fam, me)).join('')}${gap2 > 0 ? `<li class="gap"><span></span><div class="l2">${gap2} more</div></li>` : ''}</ol>`;
}
function miniList(a, cap = 8) {
  return `<div class="mini">${a.slice(-cap).reverse().map((x) => `<a href="${esc(coinURL(x))}"><span class="dot" style="${img(x) ? `background-image:url('${esc(img(x))}')` : ''}"></span><span>$${esc(TK(x))} <small>${ago(x.t)} ago</small></span><span>${x.grad ? 'graduated' : usd(mcOf(x))}</span></a>`).join('')}</div>`;
}
function shareText(r, f) {
  const u = new URL(coinURL(r), location.origin).href;
  const line = f.n === 1 ? `$${TK(r)} on Etchy: first launch with this ticker.` : `$${TK(r)} on Etchy: launch ${f.n} with this ticker. First one: ${span(r.t - f.first.t)} earlier.`;
  return `${line}\n\nCA ${r.mint}\n${u}`;
}
function copyText(t) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t).catch(() => legacyCopy(t));
  return legacyCopy(t);
}
function legacyCopy(t) {
  return new Promise((ok, no) => { const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(a); a.select(); let r = false; try { r = document.execCommand('copy'); } catch (e) { /* none */ } a.remove(); r ? ok() : no(); });
}
function copiedFx(c) {
  const l = c.dataset.copied && c.querySelector('.lbl');
  if (!l) { toast('CA copied'); return; }
  if (!c.dataset.orig) c.dataset.orig = l.textContent;
  l.textContent = c.dataset.copied; c.classList.add('done');
  clearTimeout(c._t); c._t = setTimeout(() => { l.textContent = c.dataset.orig; c.classList.remove('done'); }, 1500);
}
function coinPage(m, want) {
  const r = S.byMint.get(m);
  const W = $('#coinwrap');
  if (!r) { document.title = 'Not on the radar yet · Rune Radar'; W.innerHTML = `<a class="back" href="${BASE}">← Live</a><div class="panel"><h3>Not on the radar yet</h3><div class="sub">${esc(want || short(m, 6))}</div><p class="mono" style="color:var(--ink2)">New launches show up within a minute. Try again shortly.</p></div>`; return; }
  const f = facts(r);
  const cl = r.creatorW ? S.byW.get(r.creatorW) || [] : [];
  const big = bigImg(r);
  document.title = `$${TK(r)} · Rune Radar`;
  const side = (r.prov || !r.creatorW) ? `
      <section class="panel pending"><h3><span class="pulse" aria-hidden="true"></span>Just launched</h3>
        <div class="sub">Creator record and market data appear within ~5 minutes.</div>
        ${mcOf(r) ? `<div class="kv"><div><b>${usd(mcOf(r))}</b><span>Mcap now</span></div></div>` : ''}</section>` : `
      <section class="panel"><h3>Creator</h3><div class="sub">${r.creatorW ? `<a href="${esc(walletURL(r.creatorW))}">${esc(short(r.creatorW, 6))}</a>` : '–'}</div>
        <div class="kv"><div><b>${cl.length || (r.prov ? '…' : 1)}</b><span>Launches</span></div><div><b>${cl.filter((x) => x.grad).length}</b><span>Graduated</span></div>
        <div><b>${usd(f.creatorBest || null)}</b><span>Best peak</span></div><div><b>${cl.length ? ago(cl[0].t) : '–'}</b><span>First seen</span></div></div>
        ${cl.length > 1 ? miniList(cl.filter((x) => x !== r)) : ''}</section>
      <section class="panel"><h3>Facts</h3><div class="sub">From Etchy's public data</div>
        <div class="kv"><div><b>${usd(mcOf(r))}</b><span>Mcap now</span></div><div><b>${r.grad ? '100%' : (r.prog || 0) + '%'}</b><span>Curve</span></div>
        <div><b>${usd(r.peak || null)}</b><span>Peak</span></div><div><b>${r.status >= 4 ? 'Yes' : r.prov ? '…' : 'Etching'}</b><span>On Bitcoin</span></div>${sentOf(r) != null ? `<div><b>₿${(sentOf(r) / 1e8).toFixed(sentOf(r) < 1e6 ? 5 : 4)}</b><span>BTC sent to fee address</span></div>` : ''}</div>
        <div class="links" style="margin-top:12px">${r.fee ? `<div class="lk"><span class="b dim">${FEE[r.fee]}</span>${r.payeeA && S.byP.get(r.payeeA)?.length > 1 ? `<span>used by ${S.byP.get(r.payeeA).length} launches</span>` : ''}</div>` : ''}
        ${f.links.map((l) => l.ref ? `<div class="lk"><span class="b dim">${l.why === 'img' ? 'Same or near-identical picture' : LINK[l.why]}</span><span>also linked by ${l.n} other launch${l.n > 1 ? 'es' : ''} (widely shared)</span></div>`
          : `<div class="lk"><span class="b dim">${l.why === 'img' ? 'Same or near-identical picture' : LINK[l.why]}</span><span>as ${l.n} earlier launch${l.n > 1 ? 'es' : ''}${l.of ? ` · first <a href="${esc(coinURL(l.of))}">$${esc(TK(l.of))}</a> ${utc(l.of.t)}` : ''}</span></div>`).join('')}</div></section>
`;
  W.innerHTML = `<a class="back" href="${BASE}">← Live</a>
  <div class="coinhead">
    <div class="art" style="${big ? `background-image:url('${esc(big)}')` : ''}"></div>
    <div><h1>$${esc(TK(r))}</h1><div class="nm">${esc(NM(r))} · launched ${ago(r.t, true)} ago</div>
      <div class="verdict">${pill(r, f, true)}</div>
    </div>
  </div>
  <div class="actions">
    <a class="btn${r.mint === META('rr-ca') ? ' primary' : ''}" href="https://etchy.fun/rune/${esc(r.mint)}" target="_blank" rel="noopener">${r.mint === META('rr-ca') ? 'Buy $RADAR' : 'View on Etchy'} <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M7 17 17 7M9 7h8v8"/></svg></a>
    <button class="btn" data-copy="${esc(r.mint)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>Copy CA</button>
    <a class="btn icon" aria-label="Share on X" title="Share on X" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(shareText(r, f))}"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.3 4.7H5.5z"/></svg></a>
  </div>
  <div class="grid2">
    <section class="panel"><h3>$${esc(TK(r))} family <small>${f.fam.length} launch${f.fam.length > 1 ? 'es' : ''}</small></h3>
      <div class="sub">Oldest first</div>${famList(f.fam, r)}</section>
    <div style="display:grid;gap:16px">${side}    </div>
  </div>`;
}
function tickerPage(T) {
  const fam = S.byT.get(tkey(T));
  if (!fam) return coinPage('');
  return coinPage(fam[fam.length - 1].mint);
}
function walletPage(w) {
  const cl = S.byW.get(w) || [];
  const W = $('#coinwrap');
  document.title = 'Creator · Rune Radar';
  W.innerHTML = `<a class="back" href="${BASE}">← Live</a>
  <div class="coinhead" style="grid-template-columns:1fr"><div><h1 style="font-size:clamp(30px,5vw,52px)">Creator ${esc(short(w, 5))}</h1><div class="nm mono">${esc(w)}</div></div></div>
  <div class="grid2"><section class="panel"><h3>Launches <small>${cl.length}</small></h3><div class="sub">Newest first</div>${cl.length ? miniList(cl, 60) : '<p class="mono" style="color:var(--ink3)">No Etchy launch from this wallet.</p>'}</section>
  <section class="panel"><h3>Record</h3><div class="sub">From Etchy's public data</div><div class="kv"><div><b>${cl.length}</b><span>Launches</span></div><div><b>${cl.filter((x) => x.grad).length}</b><span>Graduated</span></div>
  <div><b>${usd(cl.reduce((m, x) => Math.max(m, x.peak || 0), 0) || null)}</b><span>Best peak</span></div><div><b>${cl.length ? ago(cl[0].t) : '–'}</b><span>First seen</span></div></div></section></div>`;
}

// ---------------------------------------------------------------- router, search, misc
function parse() {
  let p = location.pathname;
  p = p.startsWith(BASE) ? p.slice(BASE.length) : p.replace(/^\//, '');
  p = decodeURIComponent(p).replace(/\/+$/, '');
  if (p === 'index.html' || p === '404.html') p = '';
  const g = p.split('/');
  if (!p) return { kind: 'home' };
  if (p === 'live') return { kind: 'live' };
  if (g[0] === 'by' && g[1]) return { kind: 'w', arg: g[1] };
  if (g[0] === 'c' && g[1]) return { kind: 'c', arg: g[1] };
  const tk = g[0] === 't' ? g.slice(1) : g;
  if (tk.length === 1 && MINTRE.test(tk[0]) && (S.byMint.has(tk[0]) || !S.byT.has(tkey(tk[0])))) return { kind: 'c', arg: tk[0] };
  if (tk.length === 2 && /^\d+$/.test(tk[1])) {
    const r = (S.byT.get(tkey(tk[0])) || [])[+tk[1] - 1];
    return { kind: 'c', arg: r ? r.mint : '', want: '$' + tk[0].toUpperCase() + ' #' + tk[1] };
  }
  return { kind: 't', arg: tkey(tk[0]) };
}
// A mint URL becomes /<ticker>/<n> once the coin is known (masked coins keep the mint).
function canon(R) {
  if (R.kind === 't' && S.byT.has(R.arg)) { const u = tickerURL(R.arg); if (u !== location.pathname) history.replaceState(null, '', u + location.search); return; }
  if (R.kind !== 'c' || !R.arg) return;
  const r = S.byMint.get(R.arg); if (!r) return;
  const u = coinURL(r); if (u !== location.pathname) history.replaceState(null, '', u);
}
function render(R) {
  if (R.kind === 'c') coinPage(R.arg, R.want); else if (R.kind === 't') tickerPage(R.arg); else walletPage(R.arg);
}
function route() {
  const R = parse();
  const live = R.kind === 'live', home = R.kind === 'home';
  $('#home').hidden = !home; $('#coin').hidden = home || live; $('#livepage').hidden = !live; $('#srchbtn').hidden = home;
  document.body.classList.toggle('compact', !home && !(R.kind === 'c' && R.arg === META('rr-ca')));
  if (home) { document.title = 'Rune Radar · every Etchy launch, live'; renderFeed(); renderBlips(); renderStats(); requestAnimationFrame(drawScope); return; }
  if (live) { document.title = 'All launches · Rune Radar'; renderFeed(); scrollTo(0, 0); return; }
  canon(R); render(R);
  scrollTo(0, 0);
  if (R.kind === 'c' && R.arg) dexOne(R.arg);
}
function refreshPage() {
  const R = parse(); if (R.kind === 'home' || R.kind === 'live') return;
  const y = scrollY;
  canon(R); render(R);
  scrollTo(0, y);
}
function go(u) { if (u !== location.pathname + location.search) history.pushState(null, '', u); route(); }
// Old #/c/<mint>, #/t/<T>, #/w/<wallet>, #/live links -> clean paths.
function legacy() {
  const h = decodeURIComponent(location.hash.slice(1)); if (!h.startsWith('/')) return;
  const [, k, a] = h.match(/^\/(c|t|w)\/(.+)$/) || [];
  const u = k === 'c' ? BASE + a : k === 't' ? BASE + tseg(tkey(a)) : k === 'w' ? walletURL(a) : h === '/live' ? BASE + 'live' : BASE;
  history.replaceState(null, '', u + location.search);
}
function search(q) {
  q = q.trim().replace(/^\$/, ''); if (!q) return;
  const m = q.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
  if (m) { go(S.byW.has(m[0]) && !S.byMint.has(m[0]) ? walletURL(m[0]) : mintURL(m[0])); return; }
  if (S.byT.has(tkey(q))) { go(tickerURL(tkey(q))); return; }
  toast('No launch with that ticker');
}
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1600); }
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-copy]'); if (c && c.dataset.copy) { copyText(c.dataset.copy).then(() => copiedFx(c), () => toast(c.dataset.copy)); }
  const f = e.target.closest('.seg button'); if (f) { FILTER = f.dataset.f; $$('.seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.f === FILTER)); renderFeed(); }
});
document.addEventListener('keydown', (e) => { if (e.key === '/' && document.activeElement !== $('#q')) { e.preventDefault(); if ($('#home').hidden) go(BASE); setTimeout(() => $('#q').focus(), 0); } });
$('#srchbtn').addEventListener('click', () => setTimeout(() => { $('#q').focus(); $('#q').scrollIntoView({ block: 'center' }); }, 50));
$('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const h = location.pathname; search(e.target.value); if (location.pathname !== h) e.target.value = ''; e.target.blur(); } });
setInterval(() => { for (const b of $$('[data-t]')) b.textContent = ago(+b.dataset.t); if (!$('#home').hidden) renderBlips(); }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { requestAnimationFrame(drawScope); requestAnimationFrame(tickRun); } });
window.addEventListener('popstate', route);
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#/')) { legacy(); route(); } });
// In-site links navigate with pushState (new tab / modified clicks keep the browser default).
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[href]'); if (!a || a.target || a.hasAttribute('download')) return;
  const u = new URL(a.href, location.href);
  if (u.origin !== location.origin || !u.pathname.startsWith(BASE) || u.hash) return;
  if (/\.(json|png|svg|webp|jpg|css|js|txt|woff2)$/.test(u.pathname)) return;
  e.preventDefault(); go(u.pathname + u.search);
});
window.addEventListener('resize', () => { cvW = 0; });

(async function boot() {
  if (CONFIG.xUrl) for (const id of ['xlink', 'xlink2']) { $('#' + id).href = CONFIG.xUrl; $('#' + id).hidden = false; }
  const CA = META('rr-ca');
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(CA)) {
    for (const id of ['calink', 'cbca', 'footcabtn', 'mbca']) $('#' + id).dataset.copy = CA;
    $('#mbbuy').href = 'https://etchy.fun/rune/' + CA; $('#mbar').hidden = false; document.body.classList.add('hasca');
    $('#calink').hidden = false;
    $('#cbcashort').textContent = CA.slice(0, 4) + '…' + CA.slice(-4);
    $('#cbbuy').href = 'https://etchy.fun/rune/' + CA;
    $('#cbchart').href = BASE + CA;
    $('#footcatxt').textContent = CA; $('#footca').hidden = false;
    $('#coinbar').hidden = false;
  }
  legacy();
  try { await loadIndex(false); } catch (e) { $('#upd').textContent = 'index unavailable · live only'; }
  await Promise.race([loadRecent(), new Promise((r) => setTimeout(r, 2500))]);
  route();
  loadRadar(); setInterval(loadRadar, 600000);
  await poll();
  pollDex().then(() => { if (!$('#home').hidden || !$('#livepage').hidden) renderFeed(); });
  renderPaid(); requestAnimationFrame(tickRun); loadStats(); setInterval(loadStats, 120000);
  setTimeout(pollLoop, CONFIG.pollMs);
  setInterval(() => pollDex().then(() => { if (!$('#home').hidden || !$('#livepage').hidden) renderFeed(); else refreshPage(); }), CONFIG.dexMs);
  const after = () => { if (!$('#home').hidden || !$('#livepage').hidden) renderFeed(); else refreshPage(); if (!$('#home').hidden) renderBlips(); };
  setInterval(() => loadRecent().then((ch) => { if (ch) after(); }), CONFIG.recentMs);
  window.addEventListener('storage', (e) => { if (e.key === 'rr_recent_body' && e.newValue) { try { if (applyRecent(JSON.parse(e.newValue))) after(); } catch (x) { /* ignore */ } } });
  setInterval(() => loadIndex(true).then(() => { if (!$('#home').hidden || !$('#livepage').hidden) renderFeed(); else refreshPage(); }).catch(() => {}), CONFIG.indexMs);
})();
