import { initial,parseFen,placement,squares,files,color,opposite } from './positions.js';
const knight=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]],diagonal=[[1,1],[1,-1],[-1,1],[-1,-1]],straight=[[1,0],[-1,0],[0,1],[0,-1]],all=[...diagonal,...straight];
function offset(s,dx,dy){const f=files.indexOf(s[0])+dx,r=Number(s[1])+dy;return f>=0&&f<8&&r>=1&&r<=8?files[f]+r:null;}
// Riya's local Duck/Fog rules: kings are capturable, checks are not enforced,
// castling requires unmoved king/rook and a clear path, including the duck.
export class HiddenRules {
  constructor(mode){this.mode=mode;const p=parseFen(initial);this.cells=p.cells;this.turn='w';this.rights='KQkq';this.ep='-';this.half=0;this.full=1;this.stage='move';this.result='*';this.history=[];this.pending=null;this.keys=[this.key()];}
  key(){return `${placement(this.cells)} ${this.turn} ${this.rights||'-'} ${this.ep}`;}
  fen(){return `${this.key()} ${this.half} ${this.full}`;}
  moves(side=this.turn){if(this.result!=='*')return [];if(this.stage==='duck')return squares.filter(s=>!this.cells[s]).map(s=>'@'+s);return this.pieceMoves(side);}
  pieceMoves(side){const out=[];for(const [s,p] of Object.entries(this.cells)){if(color(p)!==side)continue;const k=p.toLowerCase(),dir=side==='w'?1:-1,enemy=q=>color(q)===opposite(side),free=t=>t&&!this.cells[t];const add=(t)=>{if(!t)return;if(k==='p'&&['1','8'].includes(t[1]))for(const promo of 'qrbn')out.push(s+t+promo);else out.push(s+t);};
    if(k==='p'){const t=offset(s,0,dir);if(free(t)){add(t);const t2=offset(s,0,dir*2);if(s[1]===(side==='w'?'2':'7')&&free(t2))add(t2);}for(const d of [-1,1]){const a=offset(s,d,dir);if(a&&(enemy(this.cells[a])||(!this.cells[a]&&a===this.ep&&this.cells[offset(a,0,-dir)]===(side==='w'?'p':'P'))))add(a);}continue;}
    const dirs=k==='n'?knight:k==='b'?diagonal:k==='r'?straight:all;const max=k==='k'||k==='n'?1:7;for(const [dx,dy] of dirs)for(let i=1;i<=max;i++){const t=offset(s,dx*i,dy*i);if(!t)break;const q=this.cells[t];if(!q||enemy(q))add(t);if(q)break;}
    if(k==='k'){const r=side==='w'?'1':'8';if(s==='e'+r)for(const [right,rook,between,dest] of [['K','h','fg','g'],['Q','a','bcd','c']]){const token=side==='w'?right:right.toLowerCase();if(this.rights.includes(token)&&this.cells[rook+r]===(side==='w'?'R':'r')&&[...between].every(f=>!this.cells[f+r]))add(dest+r);}}
  }return out;}
  visible(side){const seen=new Set();for(const [s,p] of Object.entries(this.cells))if(color(p)===side)seen.add(s);for(const m of this.pieceMoves(side))seen.add(m.slice(2,4));return seen;}
  snapshot(){return {cells:{...this.cells},turn:this.turn,rights:this.rights,ep:this.ep,half:this.half,full:this.full,result:this.result,stage:this.stage,keys:[...this.keys]};}
  restore(s){Object.assign(this,s,{cells:{...s.cells},keys:[...s.keys]});this.pending=null;}
  push(uci){if(!this.moves().includes(uci))return false;if(this.stage==='duck'){for(const s of squares)if(this.cells[s]==='*')delete this.cells[s];this.cells[uci.slice(1)]='*';this.stage='move';this.history.push({before:this.pending.before,move:this.pending.move+' '+uci});this.pending=null;this.finish();return true;}
    const before=this.snapshot(),from=uci.slice(0,2),to=uci.slice(2,4),p=this.cells[from],k=p.toLowerCase(),capture=this.cells[to];let epCapture=false;if(k==='p'&&!capture&&from[0]!==to[0]){delete this.cells[to[0]+from[1]];epCapture=true;}delete this.cells[from];this.cells[to]=uci[4]?(this.turn==='w'?uci[4].toUpperCase():uci[4]):p;
    if(k==='k'){this.rights=this.rights.replace(this.turn==='w'?/[KQ]/g:/[kq]/g,'');if(Math.abs(files.indexOf(from[0])-files.indexOf(to[0]))===2){const r=from[1],rook=(to[0]==='g'?'h':'a')+r,target=(to[0]==='g'?'f':'d')+r;this.cells[target]=this.cells[rook];delete this.cells[rook];}}
    for(const [s,right] of Object.entries({a1:'Q',h1:'K',a8:'q',h8:'k'}))if(from===s||to===s)this.rights=this.rights.replace(right,'');
    this.ep=k==='p'&&Math.abs(Number(to[1])-Number(from[1]))===2?from[0]+((Number(to[1])+Number(from[1]))/2):'-';this.half=k==='p'||capture||epCapture?0:this.half+1;
    if(capture?.toLowerCase()==='k'){this.result=this.turn==='w'?'1-0':'0-1';this.history.push({before,move:uci});return true;}
    if(this.mode==='duck'){this.pending={before,move:uci};this.stage='duck';return true;}
    this.history.push({before,move:uci});this.finish();return true;
  }
  finish(){if(this.turn==='b')this.full++;this.turn=opposite(this.turn);this.keys.push(this.key());if(this.half>=100||this.keys.filter(k=>k===this.key()).length>=3||this.pieceMoves(this.turn).length===0)this.result='1/2-1/2';}
  pop(){if(this.pending){const s=this.pending.before;this.restore(s);return;}const last=this.history.pop();if(last)this.restore(last.before);}
}
