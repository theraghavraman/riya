import {storageKey} from './sitePaths';
export const PIECE_SET_IDS=['meridian','onyx','regent','glyph','neon','pixel','bubble'] as const;
export const MATERIAL_3D_IDS=['ivory','marble','wood','jade','royal','glass'] as const;
export type PieceSetId=typeof PIECE_SET_IDS[number];
export type Material3dId=typeof MATERIAL_3D_IDS[number];
export interface Preferences {pieces:PieceSetId;material3d:Material3dId;boardView:'2d'|'3d';boardTilt:'low'|'high';autoQueen:boolean;premoves:boolean;confirmResign:boolean;notifications:boolean;animation:'smooth'|'fast'|'off';speakMoves:boolean}
export const DEFAULT_PREFERENCES:Preferences={pieces:'meridian',material3d:'ivory',boardView:'3d',boardTilt:'low',autoQueen:false,premoves:false,confirmResign:true,notifications:true,animation:'smooth',speakMoves:false};
export const PREF_KEY=storageKey('preferences-v1');
let memory:Preferences={...DEFAULT_PREFERENCES};const listeners=new Set<()=>void>();let rawCache:string|null|undefined;
const oneOf=<T extends string>(list:readonly T[],v:unknown,fallback:T):T=>list.includes(v as T)?v as T:fallback;
export function getPreferences():Preferences{try{const raw=localStorage.getItem(PREF_KEY);if(raw!==rawCache){rawCache=raw;const p=JSON.parse(raw??'{}')??{};memory={pieces:oneOf(PIECE_SET_IDS,p.pieces,'meridian'),material3d:oneOf(MATERIAL_3D_IDS,p.material3d,'ivory'),boardView:p.boardView==='2d'?'2d':'3d',boardTilt:p.boardTilt==='high'?'high':'low',autoQueen:p.autoQueen===true,premoves:p.premoves===true,confirmResign:p.confirmResign!==false,notifications:p.notifications!==false,animation:oneOf(['smooth','fast','off'] as const,p.animation,'smooth'),speakMoves:p.speakMoves===true};}}catch{}return memory;}
export function setPreferences(p:Partial<Preferences>){memory={...getPreferences(),...p};try{rawCache=JSON.stringify(memory);localStorage.setItem(PREF_KEY,rawCache);}catch{}listeners.forEach(fn=>fn());}
export function subscribePreferences(fn:()=>void){listeners.add(fn);window.addEventListener('storage',fn);return()=>{listeners.delete(fn);window.removeEventListener('storage',fn);};}
