import {Chess,DEFAULT_POSITION,type Move} from 'chess.js';
import type {StockfishClient,PvLine} from '../engine/StockfishClient';
import {whiteEvaluation,gradeMove,type Evaluation,type MoveGrade,type Side} from './scoring';
export interface Study {startFen:string; moves:Move[]; headers:Record<string,string>}
export interface PositionScore {evaluation:Evaluation; lines:PvLine[]; bestmove:string|null; depth:number}
export interface GradedMove extends MoveGrade {ply:number; side:Side; san:string; bestmove:string|null; before:Evaluation; after:Evaluation}
export const uci=(m:Pick<Move,'from'|'to'|'promotion'>)=>m.from+m.to+(m.promotion??'');
export const moveInput=(s:string)=>({from:s.slice(0,2),to:s.slice(2,4),promotion:s[4]});
export function parseStudy(text:string,kind:'pgn'|'fen'):Study {
  if(text.length>60000)throw Error('Import is limited to 60,000 characters.');
  if(!text.trim())throw Error('Enter a FEN or PGN.');
  const c=new Chess();if(kind==='fen')c.load(text.trim());else c.loadPgn(text.trim());
  const moves=c.history({verbose:true});if(moves.length>500)throw Error('Import is limited to 500 half-moves.');
  const headers=c.getHeaders();if(headers.Variant&&!['standard','chess'].includes(headers.Variant.toLowerCase()))throw Error('Game Review currently supports standard chess only.');
  const startFen=moves[0]?.before??c.fen();
  if(kind==='pgn'&&!moves.length&&!headers.FEN)throw Error('No moves found in this PGN.');
  return {startFen,moves,headers};
}
export const blankStudy=():Study=>({startFen:DEFAULT_POSITION,moves:[],headers:{}});
export function positionAt(s:Study,ply:number):Chess {const c=new Chess(s.startFen);for(const m of s.moves.slice(0,ply))c.move(moveInput(uci(m)));return c;}
export function appendMove(s:Study,ply:number,move:{from:string;to:string;promotion?:string}):Study {const c=positionAt(s,ply);if(c.isGameOver())throw Error('This position is terminal.');const m=c.move(move);return {...s,moves:[...s.moves.slice(0,ply),m],headers:{}};}
export function sanLine(c:Chess,pv:string[]):string {const copy=new Chess(c.fen());const san:string[]=[];for(const u of pv.slice(0,12)){try{san.push(copy.move(moveInput(u)).san);}catch{break;}}return san.join(' ');}
export async function evaluatePosition(engine:StockfishClient,s:Study,ply:number,depth:number,multiPV=3,movetime=1800,onUpdate?:(partial:PositionScore)=>void):Promise<PositionScore>{
 const c=positionAt(s,ply);const turn=c.turn();
 if(c.isCheckmate())return {evaluation:{cp:null,mate:turn==='w'?-1:1,terminal:turn==='w'?'black-mate':'white-mate'},lines:[],bestmove:null,depth:0};
 if(c.isDraw())return {evaluation:{cp:0,mate:null,terminal:'draw'},lines:[],bestmove:null,depth:0};
 const r=await engine.search({fen:s.startFen,moves:s.moves.slice(0,ply).map(uci),options:{'Skill Level':20,UCI_LimitStrength:false,MultiPV:multiPV},go:{depth,movetime},onInfo:onUpdate?lines=>{const legalNow=new Set(c.moves({verbose:true}).map(uci));const usable=lines.filter(l=>l.pv[0]&&legalNow.has(l.pv[0]));const top=usable[0];if(!top)return;try{onUpdate({evaluation:whiteEvaluation(top,turn),lines:usable,bestmove:top.pv[0],depth:top.depth});}catch{/* incomplete line */}}:undefined});
 if(r.cancelled)throw Error('Analysis cancelled.');
 const first=r.lines[0];const legal=new Set(c.moves({verbose:true}).map(uci));
 if(!first||!r.bestmove||!legal.has(r.bestmove)||!legal.has(first.pv[0]))throw Error('Engine did not return a usable analysis. Retry at a lower depth.');
 return {evaluation:whiteEvaluation(first,turn),lines:r.lines.filter(l=>legal.has(l.pv[0])),bestmove:first.pv[0],depth:first.depth};
}
export async function analyzeGame(engine:StockfishClient,s:Study,depth:number,onProgress:(scores:PositionScore[],grades:GradedMove[])=>void,isCancelled:()=>boolean,multiPV=1):Promise<void>{
 const scores:PositionScore[]=[];const grades:GradedMove[]=[];
 await engine.newGame();
 for(let ply=0;ply<=s.moves.length;ply++){
  if(isCancelled())return;
  const score=await evaluatePosition(engine,s,ply,depth,multiPV);
  if(isCancelled())return;scores.push(score);
  if(ply>0){const m=s.moves[ply-1],before=scores[ply-1];grades.push({ply,side:m.color,san:m.san,bestmove:before.bestmove,before:before.evaluation,after:score.evaluation,...gradeMove(before.evaluation,score.evaluation,m.color,before.bestmove===uci(m))});}
  onProgress([...scores],[...grades]);
 }
}
export function openingKey(fen:string):string{return fen.split(' ').slice(0,4).join(' ');}
export interface OpeningRow {uci:string;san:string;games:number;white:number;black:number;draw:number;unknown:number}
export function openingRows(games:{pgn:string;result:string}[],fen:string):OpeningRow[]{const key=openingKey(fen),map=new Map<string,OpeningRow>();for(const g of games){try{const s=parseStudy(g.pgn,'pgn');const m=s.moves.find(m=>openingKey(m.before)===key);if(!m)continue;const id=uci(m),r=map.get(id)??{uci:id,san:m.san,games:0,white:0,black:0,draw:0,unknown:0};r.games++;if(g.result==='1-0')r.white++;else if(g.result==='0-1')r.black++;else if(g.result==='1/2-1/2')r.draw++;else r.unknown++;map.set(id,r);}catch{/* skip unreadable history */}}return [...map.values()].sort((a,b)=>b.games-a.games||a.san.localeCompare(b.san));}

export function exportStudy(s:Study):string{const c=positionAt(s,s.moves.length);for(const [key,value] of Object.entries(s.headers)){if(key==='FEN'||key==='SetUp')continue;c.setHeader(key,value);}return c.pgn({maxWidth:80})+'\n';}
