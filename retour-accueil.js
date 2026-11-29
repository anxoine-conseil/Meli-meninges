// Quand un jeu est ouvert seul (depuis Google ou un lien partagé), un bandeau ramène au cabinet de tous les jeux.
(function () {
  var inFrame = false; try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  if (inFrame) {
    // Dans la boîte à jeux, le titre est déjà affiché au-dessus : on ne le répète pas, place au jeu.
    document.documentElement.classList.add('in-frame');
    var st = document.createElement('style');
    st.textContent = 'html.in-frame header h1,html.in-frame h1.flower-title,html.in-frame h1.atelierTitle{display:none!important}'
      + 'html.in-frame header .hin{padding-top:8px!important;padding-bottom:0!important;justify-content:flex-start!important}'
      + 'html.in-frame header .rbtn{margin:0 0 8px!important;padding:6px 14px!important;min-height:40px!important;font-size:14px!important}'
      + 'html.in-frame header:not(:has(button,a,select,input)){display:none!important}';
    document.head.appendChild(st);
    return;
  }
  // Statistiques de fréquentation (Umami, sans cookie) : seulement quand le jeu est ouvert seul, pour ne pas compter deux fois.
  var u = document.createElement('script'); u.defer = true; u.src = 'https://cloud.umami.is/script.js';
  u.setAttribute('data-website-id', 'd3fcb17e-2f90-43fc-babc-f3997557076d'); u.setAttribute('data-domains', 'meli-meninges.fr,www.meli-meninges.fr');
  document.head.appendChild(u);
  var a = document.createElement('a');
  a.href = 'index.html';
  a.textContent = '← Retour à tous les jeux Méli-Méninges (gratuits)';
  a.style.cssText = 'display:block;margin:0 0 10px;padding:12px 16px;min-height:44px;box-sizing:border-box;background:#2f5d3a;color:#fff;font:700 16px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;text-decoration:none;border-radius:12px;text-align:center';
  document.body.insertBefore(a, document.body.firstChild);
})();
