import {storageKey} from './sitePaths';
import {getPreferences} from './preferences';
export const NOTICE_KEY=storageKey('notices-v1');
export interface Notice {id:string;title:string;detail:string;at:string;read:boolean}
export function notices():Notice[]{try{const v=JSON.parse(localStorage.getItem(NOTICE_KEY)??'[]');return Array.isArray(v)?v.filter(x=>x&&typeof x.id==='string'&&typeof x.title==='string'&&typeof x.detail==='string'&&typeof x.at==='string'&&typeof x.read==='boolean'):[];}catch{return [];}}
function save(rows:Notice[]){try{localStorage.setItem(NOTICE_KEY,JSON.stringify(rows.slice(0,100)));window.dispatchEvent(new Event('riya-notices'));}catch{}}
export function notify(title:string,detail:string){if(!getPreferences().notifications)return;save([{id:globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`,title,detail,at:new Date().toISOString(),read:false},...notices()]);}
export function markNoticesRead(){save(notices().map(n=>({...n,read:true})));}
export function clearNotices(){save([]);}
