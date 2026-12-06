import {storageKey} from './sitePaths';
export interface Preferences {pieces:'meridian'|'onyx';boardView:'2d'|'3d';boardTilt:'low'|'high';autoQueen:boolean;premoves:boolean;confirmResign:boolean;notifications:boolean}
export const DEFAULT_PREFERENCES:Preferences={pieces:'meridian',boardView:'3d',boardTilt:'low',autoQueen:false,premoves:false,confirmResign:true,notifications:true};
export const PREF_KEY=storageKey('preferences-v1');
let memory:Preferences={...DEFAULT_PREFERENCES};const listeners=new Set<()=>void>();let rawCache:string|null|undefined;
export function getPreferences():Preferences{try{const raw=localStorage.getItem(PREF_KEY);if(raw!==rawCache){rawCache=raw;const p=JSON.parse(raw??'{}')??{};memory={pieces:p.pieces==='onyx'?'onyx':'meridian',boardView:p.boardView==='2d'?'2d':'3d',boardTilt:p.boardTilt==='high'?'high':'low',autoQueen:p.autoQueen===true,premoves:p.premoves===true,confirmResign:p.confirmResign!==false,notifications:p.notifications!==false};}}catch{}return memory;}
export function setPreferences(p:Partial<Preferences>){memory={...getPreferences(),...p};try{rawCache=JSON.stringify(memory);localStorage.setItem(PREF_KEY,rawCache);}catch{}listeners.forEach(fn=>fn());}
export function subscribePreferences(fn:()=>void){listeners.add(fn);window.addEventListener('storage',fn);return()=>{listeners.delete(fn);window.removeEventListener('storage',fn);};}
