/* Moteur du jeu « Mot compte triple » de Méli-Méninges : dictionnaire, règles, comptage des points et adversaire.
   Le dictionnaire est un graphe de mots compact (DAWG) : chaque arête = lettre (5 bits) | fin de mot (1) | dernière arête (1) | nœud enfant (25). */
(function (root) {
'use strict';
const SIZE = 15, CENTER = 7 * 15 + 7;
const VAL = { A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 10, L: 1, M: 2, N: 1, O: 1, P: 3, Q: 8, R: 1, S: 1, T: 1, U: 1, V: 4, W: 10, X: 10, Y: 10, Z: 10 };
const COUNT = { A: 9, B: 2, C: 2, D: 3, E: 15, F: 2, G: 2, H: 2, I: 8, J: 1, K: 1, L: 5, M: 3, N: 6, O: 6, P: 2, Q: 1, R: 6, S: 6, T: 6, U: 6, V: 2, W: 1, X: 1, Y: 1, Z: 1, '?': 2 };
const P = new Array(225).fill('');
const mark = (t, list) => list.forEach(([r, c]) => { P[r * 15 + c] = t; });
mark('MT', [[0, 0], [0, 7], [0, 14], [7, 0], [7, 14], [14, 0], [14, 7], [14, 14]]);
mark('MD', [[1, 1], [2, 2], [3, 3], [4, 4], [1, 13], [2, 12], [3, 11], [4, 10], [13, 1], [12, 2], [11, 3], [10, 4], [13, 13], [12, 12], [11, 11], [10, 10], [7, 7]]);
mark('LT', [[1, 5], [1, 9], [5, 1], [5, 5], [5, 9], [5, 13], [9, 1], [9, 5], [9, 9], [9, 13], [13, 5], [13, 9]]);
mark('LD', [[0, 3], [0, 11], [2, 6], [2, 8], [3, 0], [3, 7], [3, 14], [6, 2], [6, 6], [6, 8], [6, 12], [7, 3], [7, 11], [8, 2], [8, 6], [8, 8], [8, 12], [11, 0], [11, 7], [11, 14], [12, 6], [12, 8], [14, 3], [14, 11]]);

let E = null, ROOT = 1;
function load(buf) { const a = new Uint32Array(buf); ROOT = a[0]; E = a.subarray(1); }
// index de l’arête portant la lettre l dans le nœud n (n = index de sa première arête), ou −1
function edge(n, l) { if (!n) return -1; const code = l.charCodeAt(0) - 65; for (let i = n; ; i++) { const e = E[i]; if ((e & 31) === code) return i; if (e & 64) return -1; } }
const child = i => E[i] >>> 7, isEnd = i => (E[i] & 32) !== 0;
function isWord(w) { let n = ROOT, i = -1; for (const l of w) { i = edge(n, l); if (i < 0) return false; n = child(i); } return i >= 0 && isEnd(i); }

function newBag() { const b = []; for (const [l, n] of Object.entries(COUNT)) for (let i = 0; i < n; i++) b.push(l); for (let i = b.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [b[i], b[j]] = [b[j], b[i]]; } return b; }

/* ---------- Vérifier et compter un coup ----------
   board : 225 cases, '' ou { l: 'A', j: true si joker }.  tiles : [{ s: case, l: lettre, j: joker }] */
function evaluate(board, tiles) {
  if (!tiles.length) return { ok: false, err: 'Posez au moins une lettre.' };
  const at = s => board[s] || tiles.find(t => t.s === s) || null;
  const rows = new Set(tiles.map(t => t.s / 15 | 0)), cols = new Set(tiles.map(t => t.s % 15));
  let dir;
  if (tiles.length === 1) dir = null; else if (rows.size === 1) dir = 'h'; else if (cols.size === 1) dir = 'v'; else return { ok: false, err: 'Les lettres doivent être sur une même ligne ou une même colonne.' };
  const empty = board.every(x => !x);
  if (empty && !tiles.some(t => t.s === CENTER)) return { ok: false, err: 'Le premier mot doit passer par l’étoile du centre.' };
  if (empty && tiles.length < 2) return { ok: false, err: 'Le premier mot doit avoir au moins deux lettres.' };
  const wordFrom = (s, d) => {   // toutes les cases du mot qui passe par s dans le sens d
    const dr = d === 'v' ? 1 : 0, dc = d === 'h' ? 1 : 0; let r = s / 15 | 0, c = s % 15;
    while (r - dr >= 0 && c - dc >= 0 && at((r - dr) * 15 + c - dc)) { r -= dr; c -= dc; }
    const cells = []; while (r < 15 && c < 15 && at(r * 15 + c)) { cells.push(r * 15 + c); r += dr; c += dc; }
    return cells; };
  if (!dir) { const h = wordFrom(tiles[0].s, 'h'), v = wordFrom(tiles[0].s, 'v'); dir = h.length >= v.length ? 'h' : 'v'; if (h.length < 2 && v.length < 2) return { ok: false, err: 'La lettre doit toucher un mot déjà posé.' }; }
  const main = wordFrom(tiles[0].s, dir);
  if (!tiles.every(t => main.includes(t.s))) return { ok: false, err: 'Les lettres doivent se suivre, sans trou.' };
  const words = [];
  if (main.length >= 2) words.push(main);
  for (const t of tiles) { const w = wordFrom(t.s, dir === 'h' ? 'v' : 'h'); if (w.length >= 2) words.push(w); }
  if (!empty && !words.some(w => w.some(s => board[s]))) return { ok: false, err: 'Le mot doit toucher une lettre déjà posée.' };
  const placed = new Set(tiles.map(t => t.s));
  let total = 0; const out = [];
  for (const w of words) {
    const txt = w.map(s => at(s).l).join('');
    if (!isWord(txt)) return { ok: false, err: `« ${txt} » n’est pas dans le dictionnaire.`, bad: txt };
    let sum = 0, mul = 1;
    for (const s of w) { const x = at(s), v = x.j ? 0 : VAL[x.l]; if (placed.has(s)) { const p = P[s]; sum += v * (p === 'LT' ? 3 : p === 'LD' ? 2 : 1); if (p === 'MT') mul *= 3; if (p === 'MD') mul *= 2; } else sum += v; }
    out.push({ txt, pts: sum * mul }); total += sum * mul;
  }
  const bingo = tiles.length === 7 ? 50 : 0;
  return { ok: true, words: out, score: total + bingo, bingo };
}

/* ---------- Trouver tous les coups possibles (algorithme d’Appel et Jacobson) ---------- */
function moves(board, rack) {
  const out = [];
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const dir of ['h', 'v']) {
    const get = (r, c) => dir === 'h' ? board[r * 15 + c] : board[c * 15 + r];      // r = ligne dans le sens du jeu
    const sq = (r, c) => dir === 'h' ? r * 15 + c : c * 15 + r;
    for (let r = 0; r < 15; r++) {
      // contrôles croisés : lettres permises dans chaque case vide de la ligne
      const cross = new Array(15).fill(null), anchor = new Array(15).fill(false);
      for (let c = 0; c < 15; c++) {
        if (get(r, c)) continue;
        let up = '', dn = '';
        for (let k = r - 1; k >= 0 && get(k, c); k--) up = get(k, c).l + up;
        for (let k = r + 1; k < 15 && get(k, c); k++) dn += get(k, c).l;
        const touches = up || dn || (c > 0 && get(r, c - 1)) || (c < 14 && get(r, c + 1));
        anchor[c] = !!touches || (board.every(x => !x) && sq(r, c) === CENTER);
        if (up || dn) { const ok = new Set(); for (const l of L) if (isWord(up + l + dn)) ok.add(l); cross[c] = ok; }
      }
      const rk = rack.slice();
      const record = (word, endC, placedFrom) => {
        const tiles = []; const start = endC - word.length + 1;
        for (let i = 0; i < word.length; i++) { const c = start + i; if (!get(r, c)) tiles.push({ s: sq(r, c), l: word[i].l, j: word[i].j }); }
        if (tiles.length) out.push(tiles);
      };
      const extend = (word, n, c, edgeIdx, anchorC) => {
        if (c >= 15 || !get(r, c)) {
          if (edgeIdx >= 0 && isEnd(edgeIdx) && c > anchorC) record(word, c - 1);
          if (c >= 15) return;
          if (!n) return;
          for (let i = n; ; i++) {
            const e = E[i], l = L[e & 31];
            if (!cross[c] || cross[c].has(l)) {
              let k = rk.indexOf(l), j = false; if (k < 0) { k = rk.indexOf('?'); j = true; }
              if (k >= 0) { rk.splice(k, 1); word.push({ l, j }); extend(word, child(i), c + 1, i, anchorC); word.pop(); rk.splice(k, 0, j ? '?' : l); }
            }
            if (e & 64) break;
          }
        } else {
          const i = edge(n, get(r, c).l); if (i < 0) return;
          word.push({ l: get(r, c).l, fixed: true }); extend(word, child(i), c + 1, i, anchorC); word.pop();
        }
      };
      const left = (word, n, limit, anchorC) => {
        extend(word, n, anchorC, word.length ? lastEdge : -1, anchorC);
        if (!limit || !n) return;
        for (let i = n; ; i++) {
          const e = E[i], l = L[e & 31];
          let k = rk.indexOf(l), j = false; if (k < 0) { k = rk.indexOf('?'); j = true; }
          if (k >= 0) { rk.splice(k, 1); word.push({ l, j }); const keep = lastEdge; lastEdge = i; left(word, child(i), limit - 1, anchorC); lastEdge = keep; word.pop(); rk.splice(k, 0, j ? '?' : l); }
          if (e & 64) break;
        }
      };
      let lastEdge = -1;
      for (let c = 0; c < 15; c++) {
        if (!anchor[c]) continue;
        if (c > 0 && get(r, c - 1)) {           // des lettres déjà posées juste à gauche : on part d’elles
          let s = c - 1; while (s > 0 && get(r, s - 1)) s--;
          let n = ROOT, i = -1; const word = [];
          for (let k = s; k < c; k++) { i = edge(n, get(r, k).l); if (i < 0) break; n = child(i); word.push({ l: get(r, k).l, fixed: true }); }
          if (i >= 0 && word.length === c - s) extend(word, n, c, i, c - 1);
        } else {
          let limit = 0; for (let k = c - 1; k >= 0 && !get(r, k) && !anchor[k]; k--) limit++;
          // les lettres de gauche ne doivent pas être sur des cases avec contrôle croisé : elles sont vides et sans voisin, donc libres
          lastEdge = -1; left([], ROOT, Math.min(limit, rack.length - 1), c);
        }
      }
    }
  }
  // dédoublonner (un coup d’une seule lettre peut être trouvé dans les deux sens)
  const seen = new Set(), res = [];
  for (const t of out) { const k = t.map(x => x.s + x.l + (x.j ? '*' : '')).sort().join(','); if (seen.has(k)) continue; seen.add(k); const ev = evaluate(board, t); if (ev.ok) res.push({ tiles: t, ...ev }); }
  return res;
}
// Choix de Monsieur Méninge. Niveau 1 : il joue des coups modestes ; 2 : de bons coups ; 3 : le meilleur coup.
function choose(board, rack, lvl) {
  const ms = moves(board, rack); if (!ms.length) return null;
  const keep = m => { const left = rack.slice(); m.tiles.forEach(t => { const k = left.indexOf(t.j ? '?' : t.l); if (k >= 0) left.splice(k, 1); }); let b = 0; if (left.includes('?')) b += 8; if (left.includes('S')) b += 3; const v = left.filter(l => 'AEIOUY'.includes(l)).length; b -= Math.abs(v - left.length / 2) * 2; return b; };
  ms.forEach(m => { m.rank = m.score + (lvl === 3 ? keep(m) : 0); });
  ms.sort((a, b) => b.rank - a.rank);
  if (lvl === 3) return ms[0];
  if (lvl === 2) { const top = ms.slice(0, Math.max(1, Math.ceil(ms.length * .2))); return top[Math.random() * Math.min(top.length, 6) | 0]; }
  const mid = ms.filter(m => m.score <= 18 && m.tiles.length <= 4); const pool = mid.length ? mid : ms.slice(-Math.ceil(ms.length / 2));
  return pool[Math.random() * pool.length | 0];
}

const API = { SIZE, CENTER, VAL, COUNT, PREMIUM: P, load, isWord, newBag, evaluate, moves, choose };
if (typeof module !== 'undefined') module.exports = API;
root.Lettres = API;
if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
  let ready = fetch('lettres/mots.dawg').then(r => r.arrayBuffer()).then(load);
  root.onmessage = async e => { await ready; const { id, board, rack, lvl } = e.data; root.postMessage({ id, m: choose(board, rack, lvl) }); };
}
})(typeof self !== 'undefined' ? self : globalThis);
