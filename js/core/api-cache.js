import {createMemoryCache} from './memory-cache.js';
let activeUser = null, active = false, ending = false;
const channel=typeof window!=='undefined'&&typeof BroadcastChannel!=='undefined'?new BroadcastChannel('passaporte-session'):null;
export function announceSessionChange(){channel?.postMessage('changed');}
if(channel)channel.onmessage=()=>{if(active)endSession();};
export async function jsonRequest(path, options = {}) {
  const response = await fetch('/api' + path, {
    credentials: 'same-origin', cache: 'no-store',
    ...options, headers: {'Content-Type':'application/json', ...(activeUser?{'X-Passaporte-User':activeUser.id}:{}), ...options.headers}
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401 && active) endSession();
  if (!response.ok) {
    const error = new Error(result.error || 'Falha de comunicação com servidor.');
    error.status = response.status; throw error;
  }
  return result;
}
export const cache = createMemoryCache(async path => (await jsonRequest(path)).data);
export function startSession(user) { cache.clear(); activeUser = user; active = true; ending = false; }
export function sessionUser() { return activeUser; }
export function isSessionActive() { return active && !ending; }
export function endSession(redirect = true, destination='/pages/login.html') {
  ending = true; active = false; activeUser = null; cache.clear();
  try{if(typeof sessionStorage!=='undefined')sessionStorage.removeItem('passaporte12:activeUser');}catch{}
  if (redirect) {
    document.documentElement.classList.remove('auth-ready');
    location.replace(destination);
  }
}
export function readData(path) { return active ? cache.read(path) : jsonRequest(path).then(r => r.data); }
export function writeData(path, key, options) {
  if(ending)return Promise.reject(Error('Sessão encerrada.'));
  return cache.write(key, () => jsonRequest(path, options));
}
