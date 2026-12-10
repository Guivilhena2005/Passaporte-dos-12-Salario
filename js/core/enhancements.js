(()=>{const h=document.documentElement;let prefs={};try{prefs=JSON.parse(localStorage.getItem('pass-preferences')||'{}')}catch{}function apply(){h.dataset.theme=prefs.theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):prefs.theme||'light';h.dataset.density=prefs.density||'comfortable';h.dataset.avatar=prefs.avatar||'blue';h.classList.toggle('hide-values',!!prefs.hidden);h.classList.toggle('reduce-motion',!!prefs.motion)}apply();window.addEventListener('pass-preferences',e=>{prefs=e.detail;apply()});matchMedia('(prefers-color-scheme: dark)').addEventListener('change',apply);window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();window.passInstall=e});if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});})();

// Preferência independente das configurações de perfil.
(()=>{
 const header=document.querySelector('.site-header');if(!header)return;
 const root=document.documentElement;
 let compact=false;try{compact=localStorage.getItem('pass-sidebar-compact')==='1'}catch{}
 const button=document.createElement('button');button.type='button';button.className='sidebar-toggle';
 button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg><span></span>';
 header.querySelector('.logo').after(button);
 header.querySelectorAll('nav a').forEach(a=>a.title=a.getAttribute('aria-label')||a.textContent.trim());
 function render(){root.classList.toggle('sidebar-compact',compact);const label=compact?'Expandir menu':'Recolher menu';button.setAttribute('aria-expanded',String(!compact));button.setAttribute('aria-label',label);button.title=label;button.querySelector('span').textContent=label;}
 button.addEventListener('click',()=>{compact=!compact;try{localStorage.setItem('pass-sidebar-compact',compact?'1':'0')}catch{}render()});render();
})();
