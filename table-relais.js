/* Méli-Méninges · jouer à plusieurs, chacun sur son téléphone.
   Brique commune aux jeux : créer une table (code + QR code), la rejoindre, lister les joueurs,
   lancer la partie, puis faire passer l'état du jeu et les coups par le relais du Grand Loto.

   Le téléphone qui crée la table (l'hôte) fait tourner la partie. Il publie :
     - un état public, que tout le monde voit ;
     - un état privé par joueur (ses cartes, sa flotte…), que seul ce joueur affiche.
   Les autres envoient leurs coups ; l'hôte les applique et republie.

   Usage :
     const T = MMTable.mount({
       jeu: 'familles', box: element, min: 2, max: 4, robots: ['Monsieur Méninge', 'Capucine'],
       onMode(actif),                  // le jeu cache ou remet ses réglages « seul »
       onStart(joueurs),               // hôte : joueurs = [{id, n, robot}] → le jeu démarre et appelle T.publish
       onAction(id, coup),             // hôte : un joueur a joué
       onView(pub, priv, moi),         // tous : afficher (moi = id de ce téléphone)
       exportState(), importState(s)   // hôte : pour reprendre la table après une mise en veille
     });
     T.publish(pub, {id: priv, …});    // hôte
     T.act(coup);                      // tous (l'hôte aussi)
*/
(function () {
  const NLET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const CSS = `.mmt{display:flex;flex-direction:column;gap:10px}
.mmt h3{margin:0;font-size:19px}.mmt p{margin:0}
.mmt .mmt-row{display:flex;flex-wrap:wrap;gap:8px}
.mmt button{font-weight:700;font-size:16px;font-family:inherit;min-height:48px;padding:0 16px;border-radius:14px;cursor:pointer;border:2px solid currentColor;background:#fff;color:#183b5e}
.mmt button.mmt-go{background:#183b5e;color:#fff;border-color:#183b5e}
.mmt button:disabled{opacity:.45;cursor:default}
.mmt input{font:inherit;font-size:18px;padding:10px 12px;border-radius:12px;border:2px solid #d8cbb0;width:100%;box-sizing:border-box;background:#fff;color:#2b1d0e}
.mmt .mmt-code{font:800 44px/1.1 ui-monospace,Menlo,monospace;letter-spacing:10px;text-align:center}
.mmt .mmt-qr{width:min(220px,62vw);margin:0 auto;background:#fff;padding:6px;border-radius:12px}
.mmt .mmt-qr svg{display:block;width:100%;height:auto}
.mmt ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
.mmt li{background:#fff;border:2px solid #e6d8bb;border-radius:12px;padding:8px 12px;font-weight:700}
.mmt .mmt-note{font-size:15px;color:#6e5a44}
.mmt .mmt-err{color:#b3261e;font-weight:700;min-height:1em}
.mmt-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#e9f0f8;border:2px solid #183b5e;color:#183b5e;border-radius:14px;padding:6px 10px;font-weight:700;font-size:15px}
.mmt-bar button{margin-left:auto;font-weight:700;font-size:14px;font-family:inherit;min-height:38px;padding:0 12px;border-radius:10px;border:2px solid #183b5e;background:#fff;color:#183b5e;cursor:pointer}`;

  function loadJs(src, test) {
    return new Promise((res, rej) => {
      if (test()) return res();
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  async function connect() {
    await loadJs('mqtt.min.js', () => window.mqtt);
    await loadJs('loto-relais.js', () => window.LotoRelais);
    return LotoRelais.connect();
  }
  function qrSVG(text) {
    try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (e) { return ''; }
  }

  function mount(G) {
    if (!document.getElementById('mmt-css')) { const st = document.createElement('style'); st.id = 'mmt-css'; st.textContent = CSS; document.head.appendChild(st); }
    const KEY = 'mm-table-' + G.jeu, NAMEKEY = 'mm-table-nom';
    const box = G.box, base = (G.path || G.jeu) + '/';
    const T = { active: false, host: false, me: null, players: [] };
    let N = null; // { code, db, unsub:[], joined:{}, robots:n, started, seq, last:{}, pub, priv, timer }
    const myName = () => { try { return localStorage.getItem(NAMEKEY) || ''; } catch (e) { return ''; } };
    const setName = n => { try { localStorage.setItem(NAMEKEY, n); } catch (e) {} };
    const url = c => location.origin + location.pathname + '?table=' + c;
    const p = s => base + N.code + '/' + s;
    const saved = () => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && Date.now() - s.t < 6 * 3600e3 ? s : null; } catch (e) { return null; } };
    function save() {
      if (!N) return;
      try {
        localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), code: N.code, host: T.host, name: N.name,
          joined: T.host ? N.joined : null, robots: N.robots, started: N.started, last: N.last, players: T.players,
          game: T.host && N.started && G.exportState ? { ...G.exportState(), __g: N.game } : null }));
      } catch (e) {}
    }
    function setActive(a) { T.active = a; if (G.onMode) G.onMode(a); }
    function bar() {
      return `<div class="mmt-bar">📱 Table ${esc(N.code)} · ${esc(N.name)}${T.host ? ' (vous menez)' : ''}<button type="button" data-mmt="leave">Quitter la table</button></div>`;
    }

    /* ---------- écrans ---------- */
    function home() {
      const sv = saved();
      box.innerHTML = `<div class="mmt"><h3>📱 Chacun sur son téléphone</h3>
        <p>Jouez à plusieurs, chacun sur <b>son propre téléphone</b>, dans la même pièce ou à distance : personne ne voit le jeu des autres.</p>
        <div class="mmt-row"><button class="mmt-go" type="button" data-mmt="new">Créer une table</button><button type="button" data-mmt="join">Rejoindre avec un code</button></div>
        ${sv && sv.host ? `<button type="button" data-mmt="resume">Reprendre ma table ${esc(sv.code)}</button>` : ''}
        <p class="mmt-note"><a href="jouer-en-groupe.html">📖 Comment jouer en groupe ?</a></p></div>`;
    }
    function wait(t) { box.innerHTML = `<div class="mmt"><h3>${esc(t)}</h3><p class="mmt-note">Un instant…</p></div>`; }
    function err(retry) {
      box.innerHTML = `<div class="mmt"><h3>Connexion impossible</h3><p>Vérifiez que ce téléphone est connecté à internet (wifi ou réseau mobile), puis réessayez.</p>
        <div class="mmt-row"><button class="mmt-go" type="button" data-mmt="retry">Réessayer</button><button type="button" data-mmt="leave">Annuler</button></div></div>`;
      T._retry = retry;
    }
    function joinForm(code) {
      box.innerHTML = `<div class="mmt"><h3>Rejoindre une table</h3><p>Tapez le code affiché sur le téléphone de celui qui a créé la table.</p>
        <label class="mmt-note" for="mmtCode">Code de la table</label><input id="mmtCode" class="mmt-code" maxlength="4" autocapitalize="characters" autocomplete="off" value="${esc(code || '')}">
        <label class="mmt-note" for="mmtName">Votre prénom</label><input id="mmtName" maxlength="20" value="${esc(myName())}">
        <p class="mmt-err" id="mmtErr"></p>
        <div class="mmt-row"><button class="mmt-go" type="button" data-mmt="go">Rejoindre</button><button type="button" data-mmt="leave">Annuler</button></div></div>`;
      setTimeout(() => { const i = document.getElementById(code ? 'mmtName' : 'mmtCode'); if (i) i.focus(); }, 50);
    }
    function lobby() {
      const list = T.host ? lobbyPlayers() : (N.lobby || []);
      const maxR = T.host ? Math.max(0, Math.min(robotNames(new Set(list.filter(x => !x.robot).map(x => x.n.toLowerCase()))).length, G.max - list.filter(x => !x.robot).length)) : 0;
      if (N.robots > maxR) N.robots = maxR;
      const total = list.length;
      box.innerHTML = `<div class="mmt">${bar()}
        <h3>${T.host ? 'Votre table est prête' : 'Vous êtes à la table'}</h3>
        <div class="mmt-code" aria-label="Code de la table">${esc(N.code)}</div>
        ${T.host ? `<div class="mmt-qr">${qrSVG(url(N.code))}</div><p class="mmt-note">Les autres visent ce QR code avec l’appareil photo de leur téléphone, ou ouvrent ce jeu sur meli-meninges.fr, touchent « Rejoindre avec un code » et tapent <b>${esc(N.code)}</b>.</p>
          <label class="mmt-note" for="mmtMe">Votre prénom</label><input id="mmtMe" maxlength="20" value="${esc(N.name)}">` : ''}
        <h3>Joueurs (${total} / ${G.max})</h3><ul>${list.map(x => `<li>${x.robot ? '🤖 ' : ''}${esc(x.n)}${x.id === T.me ? ' (vous)' : ''}</li>`).join('')}</ul>
        ${G.note ? `<p class="mmt-note">${esc(G.note)}</p>` : ''}
        ${T.host && (G.robots || []).length ? `<p class="mmt-note">Pas assez de monde ? Ajoutez des joueurs menés par le téléphone :</p>
          <div class="mmt-row"><button type="button" data-mmt="r-" ${N.robots ? '' : 'disabled'}>− Retirer</button><button type="button" data-mmt="r+" ${N.robots < maxR ? '' : 'disabled'}>+ ${esc(nextRobot() || 'Ajouter')}</button></div>` : ''}
        ${T.host ? `<button class="mmt-go" type="button" data-mmt="start" ${total >= G.min ? '' : 'disabled'}>${total >= G.min ? 'Commencer la partie' : `Il faut au moins ${G.min} joueurs…`}</button>`
          : '<p class="mmt-note">Celui qui a créé la table lance la partie.</p>'}</div>`;
    }
    function nextRobot() { const used = new Set(lobbyPlayers().map(x => x.n.toLowerCase())); return robotNames(used)[0]; }
    function lobbyPlayers() {
      const hum = [{ id: T.me, n: N.name, t: 0 }, ...Object.entries(N.joined).map(([id, v]) => ({ id, n: v.n, t: v.t }))].sort((a, b) => a.t - b.t).slice(0, G.max);
      const used = new Set(hum.map(x => x.n.toLowerCase()));
      const rob = robotNames(used).slice(0, N.robots).map((n, i) => ({ id: 'robot' + i, n, robot: true }));
      return [...hum.map(({ id, n }) => ({ id, n })), ...rob].slice(0, G.max);
    }
    function inGameBar() { return bar(); }
    function robotNames(used) { return (G.robots || []).filter(n => !used.has(n.toLowerCase())); }

    /* ---------- hôte ---------- */
    async function create(resume) {
      wait(resume ? 'Reprise de la table…' : 'Création de la table…');
      let r; try { r = await connect(); } catch (e) { return err(() => create(resume)); }
      const code = resume ? resume.code : Array.from({ length: 4 }, () => NLET[Math.random() * NLET.length | 0]).join('');
      T.host = true; T.me = r.uid;
      N = { code, db: r.db, unsub: [], joined: (resume && resume.joined) || {}, robots: (resume && resume.robots) || 0, started: false, last: (resume && resume.last) || {}, name: (resume && resume.name) || myName() || 'Hôte', seq: 0 };
      setActive(true);
      try { window.history.replaceState(null, '', location.pathname + '?table=' + code); } catch (e) {}
      N.unsub.push(N.db.collection(p('joueurs')).onSnapshot(s => {
        let ch = false;
        s.docs.forEach(d => { const v = d.data(); if (!v || !v.n || d.id === T.me) return; const n = String(v.n).slice(0, 20);
          if (!N.joined[d.id]) { N.joined[d.id] = { n, t: v.t || Date.now() }; ch = true; } else if (N.joined[d.id].n !== n) { N.joined[d.id].n = n; ch = true; } });
        if (ch) { save(); if (!N.started) { publishLobby(); if (!(document.activeElement && document.activeElement.id === 'mmtMe')) lobby(); } }
      }));
      N.unsub.push(N.db.collection(p('coups')).onSnapshot(s => {
        if (!N.started) return;
        s.docs.forEach(d => { const v = d.data(); if (!v || typeof v.s !== 'number') return; const last = N.last[d.id] || 0;
          if (v.s > last && v.g === N.game) { N.last[d.id] = v.s; if (T.players.some(x => x.id === d.id)) G.onAction(d.id, v.a); } });
      }));
      if (resume && resume.started && resume.game && G.importState) {
        N.started = true; N.game = resume.game.__g || 1; T.players = resume.players || []; G.importState(resume.game);
      } else { publishLobby(); lobby(); }
    }
    function publishLobby() {
      const list = lobbyPlayers();
      N.db.doc(p('etat')).set({ phase: 'attente', joueurs: list, v: Date.now() }).catch(() => {});
    }
    function start() {
      T.players = lobbyPlayers(); N.started = true; N.game = (N.game || 0) + 1; N.last = {};
      G.onStart(T.players.map(x => ({ ...x })));
    }
    T.publish = function (pub, priv) {
      if (!N || !T.host) return;
      N.pub = pub; N.priv = priv || {};
      const players = T.players;
      N.db.doc(p('etat')).set({ phase: 'jeu', g: N.game, joueurs: players, pub, v: Date.now() }).catch(() => {});
      players.forEach(x => { if (!x.robot && x.id !== T.me) N.db.doc(p('prive/' + x.id)).set({ g: N.game, priv: N.priv[x.id] || null, v: Date.now() }).catch(() => {}); });
      save();
      if (!box.querySelector('.mmt-bar') || box.querySelector('.mmt-code')) box.innerHTML = inGameBar();
      G.onView(pub, N.priv[T.me] || null, T.me);
    };
    T.restartLobby = function () { if (!T.host) return; N.started = false; publishLobby(); lobby(); save(); };

    /* ---------- les autres ---------- */
    async function join(code, name) {
      wait('Connexion à la table ' + code + '…');
      let r; try { r = await connect(); } catch (e) { return err(() => join(code, name)); }
      T.host = false; T.me = r.uid;
      N = { code, db: r.db, unsub: [], name, seq: Date.now() % 1e9, pub: null, priv: null, game: 0 };
      setActive(true); save();
      try { window.history.replaceState(null, '', location.pathname + '?table=' + code); } catch (e) {}
      await N.db.doc(p('joueurs/' + T.me)).set({ n: name, t: Date.now() }).catch(() => {});
      let got = false;
      setTimeout(() => { if (N && !got && N.code === code) box.innerHTML = `<div class="mmt">${bar()}<h3>Table introuvable</h3><p>Personne n’a encore créé la table ${esc(code)}. Vérifiez le code, ou attendez que l’autre téléphone l’ouvre.</p><button type="button" data-mmt="leave">Changer de code</button></div>`; }, 9000);
      const show = () => {
        const E = N.etat; if (!E) return;
        T.players = E.joueurs || [];
        if (E.phase === 'attente') { N.lobby = E.joueurs; lobby(); return; }
        const inGame = T.players.some(x => x.id === T.me);
        if (!inGame) { box.innerHTML = `<div class="mmt">${bar()}<h3>Partie en cours</h3><p>La partie a commencé sans vous. Vous pourrez jouer à la prochaine, quand le meneur lancera une revanche.</p></div>`; return; }
        if (N.privG !== E.g) return; // on attend ses propres cartes
        box.innerHTML = inGameBar();
        G.onView(E.pub, N.priv, T.me);
      };
      N.unsub.push(N.db.doc(p('etat')).onSnapshot(s => { if (!s.exists) return; got = true; N.etat = s.data(); show(); }));
      N.unsub.push(N.db.doc(p('prive/' + T.me)).onSnapshot(s => { if (!s.exists) return; const v = s.data(); N.priv = v.priv; N.privG = v.g; show(); }));
    }
    T.act = function (a) {
      if (!N) return;
      if (T.host) { G.onAction(T.me, a); return; }
      N.seq++;
      N.db.doc(p('coups/' + T.me)).set({ s: N.seq, g: N.etat && N.etat.g, a }).catch(() => {});
    };
    T.isRobot = id => String(id).startsWith('robot');
    T.bar = () => (N ? bar() : '');

    function leave() {
      if (N) N.unsub.forEach(f => { try { f(); } catch (e) {} });
      N = null; T.host = false; T.me = null; T.players = [];
      try { localStorage.removeItem(KEY); } catch (e) {}
      try { window.history.replaceState(null, '', location.pathname); } catch (e) {}
      setActive(false); home();
    }

    box.addEventListener('click', e => {
      const b = e.target.closest('[data-mmt]'); if (!b) return;
      const k = b.dataset.mmt;
      if (k === 'new') create();
      else if (k === 'join') joinForm('');
      else if (k === 'resume') create(saved());
      else if (k === 'leave') leave();
      else if (k === 'retry') { const f = T._retry; T._retry = null; if (f) f(); else home(); }
      else if (k === 'go') {
        const c = (document.getElementById('mmtCode').value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
        const n = (document.getElementById('mmtName').value || '').trim().slice(0, 20);
        const er = document.getElementById('mmtErr');
        if (c.length !== 4) { er.textContent = 'Le code a 4 lettres.'; return; }
        if (!n) { er.textContent = 'Écrivez votre prénom.'; return; }
        setName(n); join(c, n);
      }
      else if (k === 'r+') { N.robots++; publishLobby(); lobby(); save(); }
      else if (k === 'r-') { N.robots = Math.max(0, N.robots - 1); publishLobby(); lobby(); save(); }
      else if (k === 'start') start();
    });
    box.addEventListener('change', e => {
      if (e.target.id === 'mmtMe' && N && T.host) { N.name = (e.target.value || '').trim().slice(0, 20) || 'Hôte'; setName(N.name); setTimeout(() => { if (!N) return; publishLobby(); if (!N.started) lobby(); save(); }, 0); }
    });

    // QR code : chargé une fois
    loadJs('qrcode.js', () => window.qrcode).catch(() => {});
    home();
    // arrivée par un QR code ou reprise
    const q = new URLSearchParams(location.search).get('table'), sv = saved();
    if (q && /^[A-Za-z]{4}$/.test(q)) {
      const c = q.toUpperCase();
      if (sv && sv.code === c && sv.host) create(sv);
      else if (sv && sv.code === c && sv.name) join(c, sv.name);
      else joinForm(c);
    }
    return T;
  }
  window.MMTable = { mount };
})();
