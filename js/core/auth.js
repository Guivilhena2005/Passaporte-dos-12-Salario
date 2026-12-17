import {jsonRequest as request, sessionUser, readData, writeData, endSession, announceSessionChange} from './api-cache.js';
let pendingUser;
export function fetchCurrentUser(){return pendingUser??=request('/auth/me').then(r=>r.user).finally(()=>{pendingUser=null})}
export function currentUser(){return sessionUser()?Promise.resolve(sessionUser()):fetchCurrentUser().catch(()=>null)}
export async function login(email,password){const user=(await request('/auth/login',{method:'POST',body:JSON.stringify({email,password})})).user;announceSessionChange();return user}
export async function signup(name,email,password){return (await request('/auth/register',{method:'POST',body:JSON.stringify({name,email,password})})).user}
export async function logout(){await request('/auth/logout',{method:'POST'});announceSessionChange();endSession()}
export async function loadData(type){return readData('/data/'+type)}
export async function saveData(type,data){return writeData('/data/'+type,'/data/'+type,{method:'PUT',body:JSON.stringify({data})})}
