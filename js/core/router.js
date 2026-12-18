import {cache, isSessionActive, endSession} from './api-cache.js';
import {fetchCurrentUser} from './auth.js';

const routes = {
  inicio: {title:'Início', module:()=>import('../modules/inicio.js'), keys:['/data/planning','/finance/expenses','/finance/cycles','/finance/income','/data/goals','/finance/contributions']},
  receitas: {title:'Receitas', module:()=>import('../modules/receitas.js'), keys:['/finance/income','/finance/expenses','/data/planning','/finance/cycles']},
  planejamento: {title:'Planejamento', module:()=>import('../modules/planejamento.js'), keys:['/data/planning','/finance/expenses','/finance/cycles','/finance/income','/data/goals','/finance/contributions']},
  despesas: {title:'Despesas', module:()=>import('../modules/despesas.js'), keys:['/finance/expenses','/finance/recurring']},
  metas: {title:'Metas & Conquistas', module:()=>import('../modules/goals/goals-page.js'), keys:['/data/goals','/finance/contributions','/finance/habits','/finance/awards']},
  perfil: {title:'Perfil', module:()=>import('../modules/profile.js'), keys:[]}
};
export function routeFor(url, origin = location.origin) {
  if (url.origin !== origin) return null;
  const match = /^\/pages\/([a-z]+)\.html$/.exec(url.pathname);
  return match && Object.hasOwn(routes, match[1]) ? match[1] : null;
}
const urlFor = name => new URL('/pages/'+name+'.html',location.origin);
const templates = new Map(), downloads = new Map();
function extract(doc) {
  const main = doc.querySelector('main.shell');
  if (!main) throw Error('Tela indisponível.');
  return main.cloneNode(true);
}
async function template(name) {
  if (templates.has(name)) return templates.get(name).cloneNode(true);
  if (!downloads.has(name)) {
    downloads.set(name, (async () => {
      const response = await fetch(urlFor(name),{credentials:'same-origin',cache:'no-store'});
      if(response.redirected && new URL(response.url).pathname==='/pages/login.html'){endSession();throw Error('Sessão encerrada.');}
      if (!response.ok) throw Error('Não foi possível carregar a tela.');
      const node = extract(new DOMParser().parseFromString(await response.text(),'text/html'));
      templates.set(name,node); return node;
    })().finally(()=>downloads.delete(name)));
  }
  return (await downloads.get(name)).cloneNode(true);
}
const slowConnection = () => navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || '');
function scrollToHash(view,url,context) {
  context?.onHash?.(url);
  let id; try {id=decodeURIComponent(url.hash.slice(1));}catch{return;}
  if(!id)return;
  const target=view.querySelector('#'+CSS.escape(id));
  if(target){if(target.tagName==='DETAILS')target.open=true;target.scrollIntoView({block:'start',behavior:'instant'});}
}
export function startRouter(user) {
  const first = new URL(location.href), firstName=routeFor(first);
  if(!firstName)return;
  const initial=document.querySelector('main.shell');
  templates.set(firstName,initial.cloneNode(true));
  let current=null, serial=0, refreshRunning=false, authRunning=false, lastAuth=Date.now();
  let historyIndex=0, restoring=false;
  history.replaceState({...history.state,passIndex:0},'',first);
  const header=document.querySelector('.site-header');
  function active(name) {
    for(const a of header.querySelectorAll('nav a, .account-link')){
      const selected=routeFor(new URL(a.href))===name;
      a.classList.toggle('active',selected);
      if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    }
    for(const cls of [...document.body.classList])if(cls.startsWith('page-'))document.body.classList.remove(cls);
    document.body.classList.add('page-'+name);
    document.title=routes[name].title+' | Passaporte dos 12 Salários';
  }
  function canLeave() {
    if(cache.pending || current?.context.busy || current?.context.canLeave?.()===false){
      alert('Aguarde a gravação no banco de dados. Se houve erro, tente salvar novamente antes de trocar de página.');
      return false;
    }
    return true;
  }
  function replaceMain(view) {document.querySelector('main.shell').replaceWith(view);}
  function loading(name) {
    const view=document.createElement('main');view.className='shell';
    const intro=document.createElement('section');intro.className='intro';
    const heading=document.createElement('h1');heading.textContent=routes[name].title;intro.append(heading);
    const skeleton=document.createElement('div');skeleton.className='skeleton';skeleton.setAttribute('role','status');skeleton.setAttribute('aria-label','Carregando dados');
    view.append(intro,skeleton);return view;
  }
  async function show(url,{initialView=null,background=false}={}) {
    const name=routeFor(url), ticket=++serial;
    current?.controller.abort();
    const controller=new AbortController();
    const context={signal:controller.signal,url,user,canLeave:()=>true,busy:0};
    context.track=fn=>async(...args)=>{
      if(context.signal.aborted)return;
      context.busy++;
      try{return await fn(...args);}finally{context.busy--;}
    };
    const state={name,url,controller,context,dirty:false,ready:false,needsRefresh:false};current=state;
    context.markClean=()=>{state.dirty=false;};context.markDirty=()=>{state.dirty=true;};
    active(name);
    if(!background&&!initialView)window.scrollTo({top:0,behavior:'instant'});
    let view=initialView;
    if(!view){
      // Render cached template immediately; otherwise present heading without waiting for the network.
      view=templates.has(name)?templates.get(name).cloneNode(true):loading(name);
      replaceMain(view);
    }
    try {
      if(!initialView&&!templates.has(name)){
        const loaded=await template(name);
        if(ticket!==serial||!isSessionActive())return;
        view=loaded;replaceMain(view);
      }
      view.setAttribute('aria-busy','true');
      state.view=view;
      for(const event of ['input','change'])view.addEventListener(event,e=>{if(e.target.closest('form')&&!e.target.closest('#expense-filters'))state.dirty=true;},{capture:true,signal:controller.signal});
      view.addEventListener('close',()=>{if(!view.querySelector('dialog[open]'))context.markClean();},{capture:true,signal:controller.signal});
      const mod=await routes[name].module();
      if(ticket!==serial||!isSessionActive())return;
      await mod.mount(view,context);
      if(ticket!==serial||!isSessionActive())return;
      state.ready=true;view.removeAttribute('aria-busy');
      if(!background){scrollToHash(view,url,context);if(!initialView){const h=view.querySelector('h1');if(h){h.tabIndex=-1;h.focus({preventScroll:true});}}}
      if(!background)void refresh(state);
    } catch(error) {
      if(ticket!==serial||!isSessionActive())return;
      view.removeAttribute('aria-busy');
      const message=document.createElement('p');message.setAttribute('role','alert');message.textContent=error.message||'Falha ao carregar.';
      const retry=document.createElement('button');retry.className='btn outline';retry.textContent='Tentar novamente';retry.onclick=()=>show(url);
      view.append(message,retry);
    }
  }
  async function verify(force=false) {
    if(authRunning||!isSessionActive()||(!force&&Date.now()-lastAuth<30000))return;
    authRunning=true;
    try{const found=await fetchCurrentUser();if(!found||found.id!==user.id)endSession();else lastAuth=Date.now();}
    catch(e){if(e.status===401)endSession();}
    finally{authRunning=false;}
  }
  async function refresh(state=current,force=false) {
    if(!state?.ready||refreshRunning||cache.pending||state.context.busy||state.dirty||state.view?.querySelector('dialog[open]')||!isSessionActive())return;
    refreshRunning=true;
    try{
      const revision=cache.revision;
      const changed=await Promise.all(routes[state.name].keys.map(key=>cache.refresh(key,{force})));
      // Never replace a form the user has touched or a view that was left.
      if(revision===cache.revision&&changed.some(Boolean))state.needsRefresh=true;
      if(revision===cache.revision&&state.needsRefresh&&current===state&&!state.dirty&&!state.view?.querySelector('dialog[open]')&&!cache.pending&&!state.context.busy&&state.context.canLeave()&&isSessionActive())
        await show(state.url,{background:true});
    }catch{}finally{refreshRunning=false;}
  }
  function preload(name, data=false) {
    if(slowConnection()||!isSessionActive())return;
    void template(name).catch(()=>{});
    void routes[name].module().catch(()=>{});
    if(data&&!cache.pending)for(const key of routes[name].keys)void cache.read(key).catch(()=>{});
  }
  document.addEventListener('click',event=>{
    if(event.target.closest?.('.account-exit,#profile-logout')&&!canLeave()){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  document.addEventListener('click',event=>{
    const a=event.target.closest?.('a[href]');
    if(!a||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||a.hasAttribute('download')||(a.target&&a.target!=='_self'))return;
    const url=new URL(a.href,location.href),name=routeFor(url);
    // Keep onboarding/public pages native, but do not bypass pending autosave.
    if(!name){if(a.origin===location.origin&&!canLeave())event.preventDefault();return;}
    event.preventDefault();document.activeElement?.blur();
    if(!canLeave())return;
    if(url.href===location.href){if(current?.view)scrollToHash(current.view,url,current.context);return;}
    history.pushState({passIndex:++historyIndex},'',url);
    if(current?.name===name&&current.ready){current.url=url;current.context.url=url;scrollToHash(current.view,url,current.context);return;}
    void show(url);void verify();
  });
  window.addEventListener('popstate',()=>{
    if(restoring){restoring=false;return;}
    const url=new URL(location.href),index=history.state?.passIndex;
    if(!routeFor(url)){location.reload();return;}
    if(!canLeave()){
      if(Number.isInteger(index)&&index!==historyIndex){restoring=true;history.go(historyIndex-index);}
      else history.replaceState({passIndex:historyIndex},'',current.url);
      return;
    }
    historyIndex=Number.isInteger(index)?index:historyIndex;
    if(current?.name===routeFor(url)&&current.ready){current.url=url;current.context.url=url;scrollToHash(current.view,url,current.context);return;}
    void show(url);void verify();
  });
  for(const event of ['pointerover','focusin','touchstart'])document.addEventListener(event,e=>{
    const a=e.target.closest?.('.site-header a[href]');if(!a)return;
    const name=routeFor(new URL(a.href));if(name&&name!==current?.name)preload(name,true);
  },{passive:true});
  // Revalidate the session and only the currently displayed data periodically.
  setInterval(()=>{if(!document.hidden){void verify().then(()=>refresh(current,true));}},45000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){void verify(true).then(()=>refresh(current,true));}});
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  void show(first,{initialView:initial}).then(()=>{
    // Warm templates and modules first, then data in small batches so first paint wins.
    if(slowConnection()||!isSessionActive())return;
    const idle=window.requestIdleCallback||((fn)=>setTimeout(fn,150));
    idle(async()=>{
      for(const name of Object.keys(routes))if(name!==firstName)preload(name);
    });
  });
}
