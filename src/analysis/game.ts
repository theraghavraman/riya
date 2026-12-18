import {Chess,DEFAULT_POSITION,type Move} from 'chess.js';
import type {StockfishClient,PvLine} from '../engine/StockfishClient';
import {whiteEvaluation,gradeMove,type Evaluation,type MoveGrade,type Side} from './scoring';
export interface Study {startFen:string; moves:Move[]; headers:Record<string,string>; /** Something the player should know about the import, e.g. that only the first game was loaded. */ note?:string}
export interface PositionScore {evaluation:Evaluation; lines:PvLine[]; bestmove:string|null; depth:number}
export interface GradedMove extends MoveGrade {ply:number; side:Side; san:string; bestmove:string|null; before:Evaluation; after:Evaluation}
export const uci=(m:Pick<Move,'from'|'to'|'promotion'>)=>m.from+m.to+(m.promotion??'');
export const moveInput=(s:string)=>({from:s.slice(0,2),to:s.slice(2,4),promotion:s[4]});
/** Move number of a move as printed in a score sheet, from the position before it (so FEN starts count from their own move number). */
export function moveNumber(m:Pick<Move,'before'>):number{const n=Number(m.before.split(' ')[5]);return Number.isInteger(n)&&n>0?n:1;}
const TAG=/^\s*\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/;
/** Splits a PGN file into its first game and whether more games follow it. */
export function firstPgnGame(text:string):{pgn:string;more:boolean}{
 const lines=text.split(/\r?\n/);let depth=0,moves=false;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  // A tag line after the first game's moves (and outside a {comment}) starts the next game.
  if(depth===0&&moves&&TAG.test(line))return {pgn:lines.slice(0,i).join('\n').trim(),more:true};
  if(depth===0&&TAG.test(line))continue;
  for(const ch of line){if(ch==='{')depth++;else if(ch==='}'&&depth>0)depth--;}
  if(line.trim()&&!line.trim().startsWith('%'))moves=true;
 }
 return {pgn:text.trim(),more:false};
}
function pgnTags(pgn:string):Record<string,string>{const out:Record<string,string>={};for(const line of pgn.split(/\r?\n/)){const m=TAG.exec(line);if(m)out[m[1]]=m[2].replace(/\\(.)/g,'$1');else if(line.trim())break;}return out;}
const STANDARD=['standard','chess'];
export function parseStudy(text:string,kind:'pgn'|'fen'):Study {
  if(text.length>60000)throw Error('Import is limited to 60,000 characters.');
  if(!text.trim())throw Error('Enter a FEN or PGN.');
  let note:string|undefined;const c=new Chess();
  if(kind==='fen')c.load(text.trim());
  else{
   const {pgn,more}=firstPgnGame(text);
   // Check the variant first: a Chess960 game usually fails to load at all, with a confusing parser message.
   const variant=pgnTags(pgn).Variant;if(variant&&!STANDARD.includes(variant.toLowerCase()))throw Error('Game Review currently supports standard chess only.');
   c.loadPgn(pgn);
   if(more)note='This file holds more than one game; only the first one was loaded.';
  }
  const moves=c.history({verbose:true});if(moves.length>500)throw Error('Import is limited to 500 half-moves.');
  const headers=c.getHeaders();if(headers.Variant&&!STANDARD.includes(headers.Variant.toLowerCase()))throw Error('Game Review currently supports standard chess only.');
  const startFen=moves[0]?.before??c.fen();
  if(kind==='pgn'&&!moves.length&&!headers.FEN)throw Error('No moves found in this PGN.');
  return note?{startFen,moves,headers,note}:{startFen,moves,headers};
}
export const blankStudy=():Study=>({startFen:DEFAULT_POSITION,moves:[],headers:{}});
export function positionAt(s:Study,ply:number):Chess {const c=new Chess(s.startFen);for(const m of s.moves.slice(0,ply))c.move(moveInput(uci(m)));return c;}
export function appendMove(s:Study,ply:number,move:{from:string;to:string;promotion?:string}):Study {const c=positionAt(s,ply);if(c.isGameOver())throw Error('This position is terminal.');const m=c.move(move);// A new line keeps the game's details (event, players) but no longer has its result.
 const headers:Record<string,string>={...s.headers,Result:'*'};delete headers.Termination;return {startFen:s.startFen,moves:[...s.moves.slice(0,ply),m],headers};}
export function sanLine(c:Chess,pv:string[]):string {const copy=new Chess(c.fen());const san:string[]=[];for(const u of pv.slice(0,12)){try{san.push(copy.move(moveInput(u)).san);}catch{break;}}return san.join(' ');}
/** Time limit (ms) for one position in the first review pass and on the analysis board. */
export const DEFAULT_MOVETIME=1800;
export async function evaluatePosition(engine:StockfishClient,s:Study,ply:number,depth:number,multiPV=3,movetime=DEFAULT_MOVETIME,onUpdate?:(partial:PositionScore)=>void):Promise<PositionScore>{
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
