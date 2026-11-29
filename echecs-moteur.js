/* Moteur d'échecs de Méli-Méninges : règles complètes et adversaire (Monsieur Méninge).
   Plateau 0x88 : case = 16 * rangée + colonne, rangée 0 = 1re rangée (Blancs en bas).
   Pièces : signe = couleur (+ Blancs, − Noirs), 1 pion, 2 cavalier, 3 fou, 4 tour, 5 dame, 6 roi. */
(function (root) {
'use strict';
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const NDIR = [33, 31, 18, 14, -33, -31, -18, -14], BDIR = [17, 15, -17, -15], RDIR = [16, 1, -16, -1], KDIR = [17, 16, 15, 1, -1, -15, -16, -17];
const ok = s => (s & 0x88) === 0;
const sq = (f, r) => r * 16 + f;                       // f, r de 0 à 7
const name = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);

function start() {
  const b = new Int8Array(128), back = [R, N, B, Q, K, B, N, R];
  for (let f = 0; f < 8; f++) { b[sq(f, 0)] = back[f]; b[sq(f, 1)] = P; b[sq(f, 6)] = -P; b[sq(f, 7)] = -back[f]; }
  return { b, turn: 1, castle: 15, ep: -1, half: 0, full: 1 };
}
function attacked(b, s, by) {                        // la case s est-elle attaquée par la couleur by ?
  // pions
  const pr = by === 1 ? -15 : 15, pl = by === 1 ? -17 : 17;
  if (ok(s + pr) && b[s + pr] === by * P) return true;
  if (ok(s + pl) && b[s + pl] === by * P) return true;
  for (const d of NDIR) { const t = s + d; if (ok(t) && b[t] === by * N) return true; }
  for (const d of KDIR) { const t = s + d; if (ok(t) && b[t] === by * K) return true; }
  for (const d of BDIR) { let t = s + d; while (ok(t)) { const p = b[t]; if (p) { if (p === by * B || p === by * Q) return true; break; } t += d; } }
  for (const d of RDIR) { let t = s + d; while (ok(t)) { const p = b[t]; if (p) { if (p === by * R || p === by * Q) return true; break; } t += d; } }
  return false;
}
function kingSq(b, c) { for (let s = 0; s < 128; s++) if (ok(s) && b[s] === c * K) return s; return -1; }
const inCheck = (st, c = st.turn) => attacked(st.b, kingSq(st.b, c), -c);

function pseudo(st, capsOnly) {
  const b = st.b, c = st.turn, out = [];
  const add = (f, t, fl) => {
    const p = b[f], cap = fl === 'ep' ? -c * P : b[t];
    if (Math.abs(p) === P && ((t >> 4) === 7 || (t >> 4) === 0)) { for (const pr of [Q, R, B, N]) out.push({ f, t, p, c: cap, promo: pr }); }
    else out.push({ f, t, p, c: cap, fl });
  };
  for (let f = 0; f < 128; f++) {
    if (!ok(f)) { f += 7; continue; }
    const p = b[f]; if (!p || Math.sign(p) !== c) continue;
    const a = Math.abs(p);
    if (a === P) {
      const fw = c * 16, r = f >> 4, home = c === 1 ? 1 : 6;
      if (!capsOnly || ((f + fw) >> 4) === (c === 1 ? 7 : 0)) {
        if (ok(f + fw) && !b[f + fw]) { add(f, f + fw); if (r === home && !b[f + 2 * fw]) add(f, f + 2 * fw, 'dbl'); }
      }
      for (const d of [fw - 1, fw + 1]) { const t = f + d; if (!ok(t)) continue;
        if (b[t] && Math.sign(b[t]) === -c) add(f, t); else if (t === st.ep) add(f, t, 'ep'); }
    } else if (a === N || a === K) {
      for (const d of a === N ? NDIR : KDIR) { const t = f + d; if (!ok(t)) continue; const q = b[t];
        if (!q) { if (!capsOnly) add(f, t); } else if (Math.sign(q) === -c) add(f, t); }
      if (a === K && !capsOnly) {
        const r0 = c === 1 ? 0 : 0x70;
        if (f === r0 + 4 && !attacked(b, f, -c)) {
          if (st.castle & (c === 1 ? 1 : 4) && !b[r0 + 5] && !b[r0 + 6] && b[r0 + 7] === c * R && !attacked(b, r0 + 5, -c) && !attacked(b, r0 + 6, -c)) add(f, r0 + 6, 'k');
          if (st.castle & (c === 1 ? 2 : 8) && !b[r0 + 3] && !b[r0 + 2] && !b[r0 + 1] && b[r0] === c * R && !attacked(b, r0 + 3, -c) && !attacked(b, r0 + 2, -c)) add(f, r0 + 2, 'q');
        }
      }
    } else {
      for (const d of a === B ? BDIR : a === R ? RDIR : KDIR) { let t = f + d;
        while (ok(t)) { const q = b[t]; if (!q) { if (!capsOnly) add(f, t); } else { if (Math.sign(q) === -c) add(f, t); break; } t += d; } }
    }
  }
  return out;
}
const CR = { 0: 13, 7: 14, 4: 12, 0x70: 7, 0x77: 11, 0x74: 3 };   // droits de roque conservés quand une case bouge
function make(st, m) {
  const b = st.b.slice(), c = st.turn;
  b[m.t] = m.promo ? c * m.promo : m.p; b[m.f] = 0;
  if (m.fl === 'ep') b[m.t - c * 16] = 0;
  if (m.fl === 'k') { b[m.t - 1] = b[m.t + 1]; b[m.t + 1] = 0; }
  if (m.fl === 'q') { b[m.t + 1] = b[m.t - 2]; b[m.t - 2] = 0; }
  let castle = st.castle; if (m.f in CR) castle &= CR[m.f]; if (m.t in CR) castle &= CR[m.t];
  return { b, turn: -c, castle, ep: m.fl === 'dbl' ? m.f + c * 16 : -1,
    half: (Math.abs(m.p) === P || m.c) ? 0 : st.half + 1, full: st.full + (c === -1 ? 1 : 0) };
}
function legal(st) { return pseudo(st).filter(m => !inCheck(make(st, m), st.turn)); }
function key(st) { return Array.prototype.join.call(st.b, ',') + '|' + st.turn + '|' + st.castle + '|' + st.ep; }
function insufficient(b) {
  const pcs = []; for (let s = 0; s < 128; s++) if (ok(s) && b[s] && Math.abs(b[s]) !== K) pcs.push([Math.abs(b[s]), s]);
  if (!pcs.length) return true;
  if (pcs.length === 1 && (pcs[0][0] === N || pcs[0][0] === B)) return true;
  if (pcs.every(([a]) => a === B)) { const col = pcs.map(([, s]) => ((s >> 4) + (s & 7)) & 1); return col.every(x => x === col[0]); }
  return false;
}
// état de la partie : null (on continue) ou { fin: 'mat'|'pat'|'materiel'|'50coups'|'repetition', gagnant }
function status(st, history) {
  const ms = legal(st);
  if (!ms.length) return inCheck(st) ? { fin: 'mat', gagnant: -st.turn } : { fin: 'pat', gagnant: 0 };
  if (insufficient(st.b)) return { fin: 'materiel', gagnant: 0 };
  if (st.half >= 100) return { fin: '50coups', gagnant: 0 };
  if (history) { const k = key(st); if (history.filter(x => x === k).length >= 3) return { fin: 'repetition', gagnant: 0 }; }
  return null;
}

/* ---------- Évaluation : matériel + tables de position (vues côté Blancs, rangée 8 en haut) ---------- */
const VAL = [0, 100, 320, 330, 500, 900, 0];
const T = {
  1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  7: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50]
};
function pst(a, s, c, endgame) {
  const f = s & 7, r = s >> 4, idx = c === 1 ? (7 - r) * 8 + f : r * 8 + f;
  return T[a === K && endgame ? 7 : a][idx];
}
function evaluate(st) {
  const b = st.b; let mat = 0, queens = 0, minors = 0;
  for (let s = 0; s < 128; s++) { if (!ok(s)) { s += 7; continue; } const a = Math.abs(b[s]); if (a === Q) queens++; if (a === N || a === B || a === R) minors++; }
  const endgame = queens === 0 || (queens <= 2 && minors <= 2);
  for (let s = 0; s < 128; s++) { if (!ok(s)) { s += 7; continue; } const p = b[s]; if (!p) continue; const a = Math.abs(p), c = Math.sign(p);
    mat += c * (VAL[a] + pst(a, s, c, endgame)); }
  return mat * st.turn;
}

/* ---------- Recherche alpha-bêta ---------- */
const MATE = 100000;
let deadline = Infinity, nodes = 0;
class Stop {}
const order = ms => ms.sort((x, y) => ((y.c ? 10 * VAL[Math.abs(y.c)] - VAL[Math.abs(y.p)] : 0) + (y.promo ? 800 : 0)) - ((x.c ? 10 * VAL[Math.abs(x.c)] - VAL[Math.abs(x.p)] : 0) + (x.promo ? 800 : 0)));
function quiesce(st, a, be, qd) {
  if ((++nodes & 2047) === 0 && Date.now() > deadline) throw new Stop();
  const stand = evaluate(st); if (stand >= be) return be; if (stand > a) a = stand;
  if (qd > 6) return a;
  for (const m of order(pseudo(st, true))) {
    if (Math.abs(m.c) === K) return MATE;
    const n = make(st, m); if (inCheck(n, st.turn)) continue;
    const v = -quiesce(n, -be, -a, qd + 1); if (v >= be) return be; if (v > a) a = v; }
  return a;
}
function search(st, d, a, be, ply) {
  if ((++nodes & 2047) === 0 && Date.now() > deadline) throw new Stop();
  if (st.half >= 100) return 0;
  const chk = inCheck(st);
  if (d <= 0 && !chk) return quiesce(st, a, be, 0);
  let any = false, best = -Infinity;
  for (const m of order(pseudo(st))) {
    const n = make(st, m); if (inCheck(n, st.turn)) continue; any = true;
    const v = -search(n, d - 1, -be, -a, ply + 1);
    if (v > best) best = v; if (v > a) a = v; if (a >= be) break; }
  if (!any) return chk ? -MATE + ply : 0;
  return best;
}
// Niveaux : 1 débutant, 2 facile, 3 moyen, 4 fort
function bestMove(st, lvl, history) {
  const ms = legal(st); if (ms.length <= 1) return ms[0] || null;
  const cfg = { 1: [1, 260, 0], 2: [2, 60, 0], 3: [4, 12, 900], 4: [7, 0, 1800] }[lvl] || [2, 60, 0];
  const [maxD, noise, ms_] = cfg;
  deadline = ms_ ? Date.now() + ms_ : Infinity; nodes = 0;
  const hist = history || [];
  let list = order(ms.slice()), best = list[0];
  try {
    for (let d = 1; d <= maxD; d++) {
      let bv = -Infinity, bm = null; const scored = [];
      for (const m of list) {
        const n = make(st, m);
        let v = -search(n, d - 1, -Infinity, Infinity, 1);
        if (hist.includes(key(n)) && v > -50) v -= 30;          // évite de tourner en rond
        v += noise ? (Math.random() - .5) * noise : 0;
        scored.push([v, m]); if (v > bv) { bv = v; bm = m; } }
      best = bm; list = scored.sort((x, y) => y[0] - x[0]).map(x => x[1]);
      if (bv > MATE - 100) break;
    }
  } catch (e) { if (!(e instanceof Stop)) throw e; }
  deadline = Infinity;
  if (lvl === 1 && Math.random() < .25) { const caps = ms.filter(m => m.c); return Math.random() < .5 && caps.length ? caps[Math.random() * caps.length | 0] : ms[Math.random() * ms.length | 0]; }
  return best;
}

const API = { P, N, B, R, Q, K, start, legal, make, inCheck, status, key, bestMove, evaluate, name, sq, ok, kingSq };
if (typeof module !== 'undefined') module.exports = API;
root.Echecs = API;
// Utilisé comme « travailleur » (Web Worker) : on reçoit la position, on renvoie le coup choisi
if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  root.onmessage = e => { const { st, lvl, history, id } = e.data; st.b = Int8Array.from(st.b);
    const m = bestMove(st, lvl, history); root.postMessage({ id, m }); };
}
})(typeof self !== 'undefined' ? self : globalThis);
