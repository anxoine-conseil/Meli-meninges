// Le chemin des nombres : fabrication de grilles à solution unique.
// Un chemin passe une seule fois par chaque case, d'une case voisine à l'autre (pas en diagonale),
// et rencontre les nombres dans l'ordre : 1, 2, 3… Le dernier nombre est la dernière case.
(function (root) {
'use strict';
function neighbours(n) {
  const nb = [];
  for (let i = 0; i < n * n; i++) {
    const r = i / n | 0, c = i % n, a = [];
    if (r > 0) a.push(i - n); if (r < n - 1) a.push(i + n); if (c > 0) a.push(i - 1); if (c < n - 1) a.push(i + 1);
    nb.push(a);
  }
  return nb;
}
const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Un chemin au hasard qui passe par toutes les cases (règle de Warnsdorff + hasard, puis « backbite » pour bien mélanger)
function randomPath(n, rnd) {
  const N = n * n, nb = neighbours(n);
  for (;;) {
    const seen = new Uint8Array(N), path = [rnd() * N | 0]; seen[path[0]] = 1;
    while (path.length < N) {
      const h = path[path.length - 1];
      const opts = nb[h].filter(x => !seen[x]);
      if (!opts.length) break;
      const deg = x => nb[x].filter(y => !seen[y]).length;
      shuffle(opts, rnd).sort((a, b) => deg(a) - deg(b));
      const x = rnd() < 0.12 && opts.length > 1 ? opts[1] : opts[0];
      seen[x] = 1; path.push(x);
    }
    if (path.length < N) continue;
    // backbite : on tord le chemin plusieurs fois, il reste complet
    for (let k = 0; k < N * 12; k++) {
      if (rnd() < 0.5) path.reverse();
      const h = path[path.length - 1], cand = nb[h].filter(x => x !== path[path.length - 2]);
      const x = cand[rnd() * cand.length | 0], j = path.indexOf(x);
      const tail = path.splice(j + 1); tail.reverse(); path.push(...tail);
    }
    return path;
  }
}

// Compte les solutions (s'arrête à 2). nums : Map case -> numéro (1..k)
function solve(n, nums, limit = 2, maxNodes = 400000, prefix = null) {
  const N = n * n, nb = neighbours(n), K = Math.max(...nums.values());
  const start = [...nums].find(([, v]) => v === 1)[0], end = [...nums].find(([, v]) => v === K)[0];
  const seen = new Uint8Array(N), path = [];
  let found = 0, nodes = 0, first = null; const sols = [];
  const mark = new Uint8Array(N); let stamp = 0; const st = new Uint16Array(N);
  function ok(head) {
    // les cases libres doivent rester d'un seul tenant et accessibles depuis la tête
    stamp++; if (stamp > 60000) { stamp = 1; st.fill(0); }
    let free = 0, reach = 0;
    for (let i = 0; i < N; i++) if (!seen[i]) free++;
    if (!free) return true;
    const q = []; for (const x of nb[head]) if (!seen[x] && st[x] !== stamp) { st[x] = stamp; q.push(x); }
    while (q.length) { const x = q.pop(); reach++; for (const y of nb[x]) if (!seen[y] && st[y] !== stamp) { st[y] = stamp; q.push(y); } }
    if (reach !== free) return false;
    // cul-de-sac : une case libre (hors fin) avec un seul accès finit forcément le chemin
    for (let i = 0; i < N; i++) if (!seen[i] && i !== end) {
      let d = 0; for (const y of nb[i]) if (!seen[y] || y === head) d++;
      if (d < 2) return false;
    }
    return true;
  }
  function go(h, want) {
    if (found >= limit || ++nodes > maxNodes) return;
    if (path.length === N) { if (h === end) { found++; sols.push(path.slice()); if (!first) first = path.slice(); } return; }
    if (h === end) return;
    for (const x of nb[h]) {
      if (seen[x]) continue;
      const v = nums.get(x);
      if (v !== undefined && v !== want) continue;
      seen[x] = 1; path.push(x);
      if (ok(x)) go(x, v !== undefined ? want + 1 : want);
      seen[x] = 0; path.pop();
      if (found >= limit || nodes > maxNodes) return;
    }
  }
  if (prefix && prefix.length) {
    for (const x of prefix) { seen[x] = 1; path.push(x); }
    let want = 1; for (const x of prefix) if (nums.get(x) === want) want++;
    go(prefix[prefix.length - 1], want);
  } else { seen[start] = 1; path.push(start); go(start, 2); }
  return { count: found, sol: first, sols, complete: nodes <= maxNodes };
}

// Une grille : taille n, environ k nombres, solution unique
function make(n, k, rnd = Math.random) {
  for (let tries = 0; tries < 40; tries++) {
    const path = randomPath(n, rnd), N = n * n;
    const idx = new Set([0, N - 1]);
    while (idx.size < k) idx.add(1 + (rnd() * (N - 2) | 0));
    const build = () => { const m = new Map(); [...idx].sort((a, b) => a - b).forEach((i, j) => m.set(path[i], j + 1)); return m; };
    let nums = build(), ok = false;
    for (let add = 0; add < N; add++) {
      const r = solve(n, nums, 2);
      if (!r.complete) break;
      if (r.count === 1) { ok = true; break; }
      // une autre solution existe : on ajoute un nombre là où elle s'écarte du chemin voulu
      const other = r.sols.find(q => q.some((x, i) => x !== path[i]));
      if (!other) break;
      let i = 0; while (other[i] === path[i]) i++;
      idx.add(i); nums = build();
    }
    if (ok) return { n, path, nums: [...nums].map(([cell, v]) => [cell, v]) };
  }
  return null;
}
root.Chemin = { make, solve, neighbours, randomPath };
if (typeof module !== 'undefined') module.exports = root.Chemin;
})(typeof window !== 'undefined' ? window : globalThis);
