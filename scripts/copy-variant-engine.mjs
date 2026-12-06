import { readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root='node_modules/ffish-es6',out='public/variant-engine',pkg=JSON.parse(readFileSync(`${root}/package.json`,'utf8'));
if(pkg.version!=='0.7.10')throw Error('Unexpected ffish version');
mkdirSync(out,{recursive:true});const files={};for(const name of ['ffish.js','ffish.wasm']){const path=`${root}/${name}`;if(!existsSync(path))throw Error(`Missing variant asset ${path}`);copyFileSync(path,`${out}/${name}`);const bytes=readFileSync(path);if(!bytes.length)throw Error(`Empty ${name}`);files[name]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};}
copyFileSync('LICENSE',`${out}/COPYING.txt`);
writeFileSync(`${out}/manifest.json`,JSON.stringify({package:'ffish-es6',version:pkg.version,license:'GPL-3.0',files},null,2)+'\n');
console.log('Packaged local variant rules WASM');
