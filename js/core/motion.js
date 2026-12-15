(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const nav = document.querySelector('.landing-nav');
  if (nav) {
    const menu = nav.querySelector('nav');
    menu.id = 'landing-menu'; menu.setAttribute('aria-label','Navegação principal');
    const toggle = document.createElement('button');
    toggle.className = 'nav-toggle'; toggle.type = 'button';
    toggle.setAttribute('aria-label','Abrir menu'); toggle.setAttribute('aria-controls',menu.id);
    toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    nav.insertBefore(toggle,nav.querySelector('.button'));
    const setMenu = open => {nav.classList.toggle('menu-open',open);toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Fechar menu':'Abrir menu');};
    setMenu(false); toggle.addEventListener('click',()=>setMenu(!nav.classList.contains('menu-open')));
    menu.addEventListener('click',()=>setMenu(false));
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('menu-open')){setMenu(false);toggle.focus();}});
    document.addEventListener('click',e=>{if(!nav.contains(e.target))setMenu(false);});
    const links = [...menu.querySelectorAll('a[href^="#"]')];
    const update = () => {nav.classList.toggle('is-scrolled',scrollY>24);let active=null;for(const a of links){const section=document.getElementById(a.hash.slice(1));if(section&&section.getBoundingClientRect().top<=innerHeight*.35)active=a;}for(const a of links){if(a===active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');}};
    let queued=false;addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;update();});}},{passive:true});update();
  }
  if ('IntersectionObserver' in window && !reduced.matches) {
    const observer = new IntersectionObserver(entries=>{for(const e of entries){const el=e.target;if(e.isIntersecting)el.classList.remove('motion-away');else{el.style.setProperty('--motion-offset',e.boundingClientRect.top<0?'-18px':'18px');el.classList.add('motion-away');}}},{threshold:0});
    const selector='.landing-nav~main section:not(.hero) > h2,.landing-nav~main section:not(.hero) > p,.pots article,.feature-grid article,.faq details,.install-section > div,.shell .intro,.shell .card,.shell .stat-card,.shell .finance-card,.shell .goal-card,.shell .stat,.shell .finance-line,.shell .awards-grid article,.shell .profile-banner,.shell .profile-grid > .section,.shell .category-chart > div,.shell .cycle-grid > span,.shell .habit-feature,.shell .section > h2';
    const scan=()=>document.querySelectorAll(selector).forEach(el=>{if(!el.classList.contains('motion-reveal')){el.classList.add('motion-reveal');observer.observe(el);}});
    scan();const root=document.querySelector('.shell');if(root)new MutationObserver(records=>{for(const r of records)for(const n of r.removedNodes)if(n.nodeType===1){observer.unobserve(n);n.querySelectorAll('.motion-reveal').forEach(el=>observer.unobserve(el));}scan();}).observe(root,{childList:true,subtree:true});
    reduced.addEventListener('change',()=>{if(reduced.matches){observer.disconnect();document.querySelectorAll('.motion-away').forEach(el=>el.classList.remove('motion-away'));}});
  }
  // Warm only public static modules, never user data or authenticated HTML.
  const modules = {'inicio.html':'inicio.js','receitas.html':'receitas.js','planejamento.html':'planejamento.js','despesas.html':'despesas.js','metas.html':'goals/goals-page.js','perfil.html':'profile.js'};
  const warmed = new Set();
  function warm(event) {
    if (navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || '')) return;
    const a = event.target.closest?.('.site-header a[href]');
    if (!a) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname || !url.pathname.startsWith('/pages/')) return;
    const module = modules[url.pathname.split('/').pop()];
    if (!module || warmed.has(module)) return;
    warmed.add(module);
    const link = document.createElement('link');
    link.rel = 'modulepreload'; link.href = '/js/modules/' + module;
    document.head.append(link);
  }
  document.addEventListener('pointerover', warm, {passive:true});
  document.addEventListener('focusin', warm);
  document.addEventListener('touchstart', warm, {passive:true});
  // Native navigation: no artificial delay, preserves history and unsaved-form guards.
})();
