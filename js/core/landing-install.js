(()=>{
 let pending=null;
 const button=document.getElementById('install-app'),status=document.getElementById('install-status');
 if(!button||!status)return;
 const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 function markInstalled(){button.disabled=true;button.textContent='Aplicativo instalado';status.textContent='O Passaporte já está disponível neste dispositivo.';}
 if(installed())markInstalled();
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();pending=e});
 window.addEventListener('appinstalled',()=>{pending=null;markInstalled()});
 button.addEventListener('click',async()=>{
  if(pending){const prompt=pending;pending=null;try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted'){status.textContent='Solicitação de instalação aceita.';return}}catch{} }
  status.textContent=/iPad|iPhone|iPod/.test(navigator.userAgent)?'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.':'No Chrome ou Edge, abra o menu do navegador e procure Instalar aplicativo ou Adicionar à tela inicial, se disponível.';
 });
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
})();
