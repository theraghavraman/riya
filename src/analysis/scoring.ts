import type { PvLine } from '../engine/StockfishClient';
export type Side = 'w'|'b';
export type Quality = 'Best'|'Good'|'Inaccuracy'|'Mistake'|'Blunder';
export interface Evaluation { cp: number|null; mate: number|null; terminal?:"white-mate"|"black-mate"|"draw" }
export interface MoveGrade { quality: Quality; loss: number; accuracy: number }
export const QUALITIES: Quality[]=['Best','Good','Inaccuracy','Mistake','Blunder'];
export const QUALITY_MARK: Record<Quality,string>={Best:'✦',Good:'●',Inaccuracy:'≈',Mistake:'◇',Blunder:'×'};
export function whiteEvaluation(line: Pick<PvLine,'cp'|'mate'>, turn:Side):Evaluation {
  if (line.mate!==null && Number.isFinite(line.mate)) return {cp:null,mate:line.mate*(turn==='w'?1:-1)};
  if(line.cp===null||!Number.isFinite(line.cp)) throw Error('Engine returned no exact score.');
  return {cp:line.cp*(turn==='w'?1:-1),mate:null};
}
// A bounded, explicitly Riya-specific score. Mate distances are kept for display,
// not interpreted as a calibrated centipawn value.
export function whiteChance(e:Evaluation):number {return e.mate!==null?(e.mate>0?100:0):100/(1+Math.exp(-0.00368208*Math.max(-2000,Math.min(2000,e.cp??0))));}
export function gradeMove(before:Evaluation,after:Evaluation,side:Side,isBest:boolean):MoveGrade {
  const loss=isBest?0:Math.max(0,(whiteChance(before)-whiteChance(after))*(side==='w'?1:-1));
  const quality:Quality=isBest||loss<=1?'Best':loss<=5?'Good':loss<=12?'Inaccuracy':loss<=25?'Mistake':'Blunder';
  return {quality,loss,accuracy:Math.max(0,Math.min(100,100-loss))};
}
export function meanAccuracy(rows:MoveGrade[]):number|null{return rows.length?rows.reduce((n,r)=>n+r.accuracy,0)/rows.length:null;}
export function displayEval(e?:Evaluation|null):string{if(!e)return '—';if(e.terminal==='white-mate')return 'White mates';if(e.terminal==='black-mate')return 'Black mates';if(e.terminal==='draw')return 'Draw';if(e.mate!==null)return e.mate>0?`M${e.mate}`:`−M${Math.abs(e.mate)}`;const p=(e.cp??0)/100;return `${p>0?'+':''}${p.toFixed(2)}`;}
export function graphEval(e:Evaluation):number{return e.mate!==null?(e.mate>0?10:-10):Math.max(-10,Math.min(10,(e.cp??0)/100));}
