"use client";
import { useSyncExternalStore } from "react";
import { BOARD_THEMES, DEFAULT_BOARD_THEME } from "@/lib/boardThemes";
import {usePreferences} from "@/hooks/usePreferences";
import {setPreferences} from "@/lib/preferences";
import { storageKey } from "@/lib/sitePaths";
const key=storageKey("board-theme");
let memory=DEFAULT_BOARD_THEME.id;
const listeners=new Set<()=>void>();
function subscribe(fn:()=>void){listeners.add(fn);window.addEventListener("storage",fn);return ()=>{listeners.delete(fn);window.removeEventListener("storage",fn)}}
function snapshot(){try{return localStorage.getItem(key)??memory}catch{return memory}}
export function useBoardTheme(){const id=useSyncExternalStore(subscribe,snapshot,()=>DEFAULT_BOARD_THEME.id);return BOARD_THEMES.find(t=>t.id===id)??DEFAULT_BOARD_THEME;}
export function BoardAppearance(){const theme=useBoardTheme();const prefs=usePreferences();return <><div className="riya-board-appearance" aria-label="Board appearance"><span>Board finish</span><div className="flex gap-2">{BOARD_THEMES.map(t=><button type="button" key={t.id} aria-label={t.name} aria-pressed={t.id===theme.id} title={t.name} className="riya-swatch" onClick={()=>{memory=t.id;try{localStorage.setItem(key,t.id)}catch{}listeners.forEach(f=>f())}} style={{background:`linear-gradient(135deg,${t.light} 50%,${t.dark} 50%)`}} />)}</div></div><div className="riya-board-appearance flex-wrap" aria-label="Board dimension"><span>Board view</span><div className="flex flex-wrap gap-1"><button type="button" className="riya-view" aria-pressed={prefs.boardView==="2d"} onClick={()=>setPreferences({boardView:"2d"})}>2D</button><button type="button" className="riya-view" aria-pressed={prefs.boardView==="3d"} onClick={()=>setPreferences({boardView:"3d"})}>3D</button>{prefs.boardView==="3d"&&<><button type="button" className="riya-view" aria-pressed={prefs.boardTilt==="low"} onClick={()=>setPreferences({boardTilt:"low"})}>Table</button><button type="button" className="riya-view" aria-pressed={prefs.boardTilt==="high"} onClick={()=>setPreferences({boardTilt:"high"})}>Overhead</button></>}</div></div></>}
