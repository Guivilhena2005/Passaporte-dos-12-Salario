import {jsonRequest as request, sessionUser, readData, writeData, endSession, announceSessionChange,cache} from './api-cache.js';
let pendingUser;
export function fetchCurrentUser(){return pendingUser??=request('/auth/me').then(r=>r.user).finally(()=>{pendingUser=null})}
export function currentUser(){return sessionUser()?Promise.resolve(sessionUser()):fetchCurrentUser().catch(e=>{if(e.status===401)return null;throw e;})}
export async function login(email,password){const user=(await request('/auth/login',{method:'POST',body:JSON.stringify({email,password})})).user;announceSessionChange();return user}
export async function signup(name,email,password){return (await request('/auth/register',{method:'POST',body:JSON.stringify({name,email,password})})).user}
export async function logout(){await request('/auth/logout',{method:'POST'});announceSessionChange();endSession(true,'/')}
export async function loadData(type){return readData('/data/'+type)}
export async function saveData(type,data,expected=null){try{return await writeData('/data/'+type,'/data/'+type,{method:'PUT',body:JSON.stringify({data,expected})});}finally{if(type==='goals')cache.invalidate('/finance/contributions');}}
