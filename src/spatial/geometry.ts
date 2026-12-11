/** Riya's original faceted chess sculptures. Orthographic projection of actual 3D vertices.
 * The board plane is z=0; positive z points upward. No external models or textures. */
export type Kind='p'|'n'|'b'|'r'|'q'|'k'|'*';
export type Vec=[number,number,number];
export type Face=Vec[];
export type Tilt='low'|'high';
export const angle=(tilt:Tilt)=>tilt==='low'?52:68;
export const elevation=(tilt:Tilt)=>angle(tilt)*Math.PI/180;
export const rowScale=(tilt:Tilt)=>Math.sin(elevation(tilt));
export const project=(v:Vec,tilt:Tilt):[number,number]=>[v[0],v[1]*rowScale(tilt)-v[2]*Math.cos(elevation(tilt))];
export const depth=(v:Vec,tilt:Tilt)=>v[1]*Math.cos(elevation(tilt))+v[2]*rowScale(tilt);
const radial=(radius:number,z:number,i:number,n:number):Vec=>[radius*Math.cos(i*2*Math.PI/n),radius*Math.sin(i*2*Math.PI/n),z];
function lathe(profile:readonly (readonly [number,number])[],n=16):Face[]{const faces:Face[]=[];for(let j=0;j<profile.length-1;j++)for(let i=0;i<n;i++){const [r,z]=profile[j],[s,w]=profile[j+1];faces.push([radial(r,z,i,n),radial(r,z,i+1,n),radial(s,w,i+1,n),radial(s,w,i,n)]);}return faces;}
function prism(profile:[number,number][],thickness:number):Face[]{const a:Vec[]=profile.map(([x,z])=>[x,-thickness/2,z]),b:Vec[]=profile.map(([x,z])=>[x,thickness/2,z]);const result:Face[]=[a.slice().reverse(),b];for(let i=0;i<a.length;i++){const j=(i+1)%a.length;result.push([a[i],a[j],b[j],b[i]]);}return result;}
function box(x:number,y:number,z:number,w:number,d:number,h:number):Face[]{const a:Vec=[x,y,z],b:Vec=[x+w,y,z],c:Vec=[x+w,y+d,z],e:Vec=[x,y+d,z],f:Vec=[x,y,z+h],g:Vec=[x+w,y,z+h],i:Vec=[x+w,y+d,z+h],j:Vec=[x,y+d,z+h];return [[a,e,c,b],[a,b,g,f],[b,c,i,g],[c,e,j,i],[e,a,f,j],[f,g,i,j]];}
const base:[[number,number],[number,number],[number,number],[number,number],[number,number]]=[[.28,0],[.33,.055],[.33,.10],[.29,.145],[.24,.17]];
const body=(...p:[number,number][])=>lathe([...base,...p]);
const models:Record<Kind,Face[]>={
 p:body([.20,.23],[.14,.39],[.15,.47],[.22,.50],[.21,.54],[.13,.56],[.19,.61],[.20,.70],[.15,.77],[.07,.81],[0,.82]),
 n:[...body([.20,.22],[.22,.29],[.22,.34],[0,.35]),...prism([[-.21,.32],[.23,.32],[.20,.53],[.12,.71],[.03,.84],[-.05,.96],[-.10,.80],[-.19,.76],[-.32,.57],[-.30,.49],[-.19,.46],[-.04,.58],[-.12,.42]],.28),...box(-.15,.145,.69,.04,.015,.045)],
 b:body([.19,.26],[.13,.47],[.16,.55],[.24,.59],[.24,.63],[.13,.67],[.21,.73],[.19,.82],[.11,.92],[0,1.04]),
 r:[...body([.25,.24],[.21,.54],[.25,.61],[.30,.66],[.30,.75],[.20,.75],[.20,.66],[0,.66]),...Array.from({length:4},(_,i)=>{const x=i%2===0?-.23:.07,y=i<2?-.23:.07;return box(x,y,.75,.16,.16,.16)}).flat()],
 q:[...body([.19,.25],[.12,.55],[.15,.68],[.25,.72],[.24,.76],[.17,.79],[.30,.98],[.22,.99],[.12,.84],[.07,.84],[0,.84]),...lathe([[.10,.88],[.14,.93],[.14,1.02],[.08,1.08],[0,1.09]]),...Array.from({length:6},(_,i)=>lathe([[.045,.96],[.07,1.00],[.055,1.055],[0,1.09]],8).map(f=>f.map(([x,y,z])=>[x+.245*Math.cos(i*Math.PI/3),y+.245*Math.sin(i*Math.PI/3),z] as Vec))).flat()],
 k:[...body([.20,.25],[.15,.55],[.18,.69],[.26,.74],[.24,.80],[.14,.83],[.12,.94],[0,.94]),...box(-.055,-.055,.90,.11,.11,.30),...box(-.17,-.055,1.03,.34,.11,.10)],
 '*':[...lathe([[.30,0],[.35,.10],[.33,.25],[.19,.35],[0,.36]]),...lathe([[.10,.29],[.19,.35],[.20,.49],[.13,.60],[0,.64]]).map(f=>f.map(([x,y,z])=>[x+.13,y,z] as Vec)),...prism([[.25,.43],[.45,.40],[.25,.35]],.14)]
};
export const PALETTES={w:'#efdbb7',b:'#57486b',amber:'#c17c32',teal:'#287e86',pearl:'#e8d7ba',violet:'#7655a6',duck:'#e9b54b'} as const;
export type Material=keyof typeof PALETTES;
function shade(hex:string,m:number){const nums=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));return '#'+nums.map(n=>Math.max(0,Math.min(255,Math.round(n*m+(m>1?(m-1)*25:0)))).toString(16).padStart(2,'0')).join('');}
function luminance(hex:string){const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);return .2126*r+.7152*g+.0722*b;}
export interface ProjectedFace {points:string;fill:string;depth:number}
/** `color` overrides the material colour (used for the 3D piece-material setting). */
export function pieceFaces(kind:Kind,material:Material,tilt:Tilt,color?:string):ProjectedFace[]{const base=color??PALETTES[material];const darkBase=color?luminance(color)<.45:material==='b'||material==='violet';const faces=models[kind].map(face=>{const a=face[0],b=face[1],c=face[2],u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const len=Math.hypot(...normal)||1;const light=Math.max(-1,Math.min(1,(-.5*normal[0]-.65*normal[1]+.7*normal[2])/len));return {points:face.map(v=>project(v,tilt).map(n=>n.toFixed(4)).join(',')).join(' '),fill:shade(base,.83+light*.30),depth:face.reduce((n,v)=>n+depth(v,tilt),0)/face.length};}).sort((a,b)=>a.depth-b.depth);if(kind==='b'){const slit:Face=[[-.09,.179,.745],[-.035,.195,.745],[.095,.1,.925],[.04,.115,.925]];faces.push({points:slit.map(v=>project(v,tilt).map(n=>n.toFixed(4)).join(',')).join(' '),fill:shade(base,darkBase?1.42:.48),depth:Math.max(...faces.map(f=>f.depth))+.01});}return faces;}
export function parseFenPieces(fen:string):Record<string,string>{const cells:Record<string,string>={};const ranks=fen.split(' ')[0].split('/');if(ranks.length!==8)return cells;for(let r=0;r<8;r++){let f=0;for(const p of ranks[r]){if(/[1-8]/.test(p))f+=Number(p);else if(/[prnbqkPRNBQK]/.test(p)&&f<8)cells['abcdefgh'[f++]+(8-r)]=p;}}return cells;}
export function standardCoords(sq:string,orientation:'white'|'black'):[number,number]{const col=sq.charCodeAt(0)-97,row=8-Number(sq[1]);return orientation==='white'?[col,row]:[7-col,7-row];}
