import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {policy,withPolicy,resolveSite,prepare} from '../scripts/prepare-launch.mjs';
const read=p=>readFileSync(p,'utf8');
function fixture(t,base='/repo',url='https://example.github.io/repo'){
 const dir=mkdtempSync(join(tmpdir(),'riya-launch-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const site=resolveSite(base,url);
 const file=(p,body)=>{mkdirSync(join(dir,p,'..'),{recursive:true});writeFileSync(join(dir,p),body);};
 for(const path of ['','play/bot/','games/','variants/'])file(path+'index.html',`<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="${site.root}${path}"><meta name="robots" content="${!site.publicSite||path==='games/'?'noindex':'index'}, follow"><script>window.valid=1;</script></head><body>Riya ${path}</body></html>`);
 file('_next/static/chunks/app.js','console.log("fixture")');file('engine/test.wasm',Buffer.from([0,97,115,109]));file('puzzle-data/shard.json','{}');file('manifest.webmanifest',read('public/manifest.webmanifest'));
 mkdirSync(join(dir,'brand'));for(const f of ['icon-192.png','icon-512.png','maskable-512.png','icon-180.png'])copyFileSync('public/brand/'+f,join(dir,'brand',f));
 return {dir,base,siteUrl:url};
}
test('canonical base is applied exactly once',()=>{assert.equal(resolveSite('/repo','https://example.github.io/repo/').root,'https://example.github.io/repo/');assert.equal(resolveSite('/repo','https://example.github.io').root,'https://example.github.io/repo/');assert.equal(resolveSite('','https://example.com').root,'https://example.com/');assert.equal(resolveSite('/repo','http://localhost:3000').publicSite,false);});
test('invalid deployment URLs fail closed',()=>{for(const [b,u] of [['/repo/','https://example.com'],['/repo','https://example.com/wrong'],['','http://example.com'],['','https://user:password@example.com'],['','https://example.com/?test=1']])assert.throws(()=>resolveSite(b,u));});
test('CSP hashes exact inline scripts and excludes unsafe-inline scripts',()=>{const html='<html><head><meta charset="utf-8"><script>one();</script><script src="a.js"></script><script>two();</script></head></html>';const out=withPolicy(html);const digest=s=>createHash('sha256').update(s).digest('base64');assert.ok(policy(html).includes(`'sha256-${digest('one();')}'`));assert.ok(policy(html).includes(`'sha256-${digest('two();')}'`));assert.doesNotMatch(policy(html).split(';')[1],/unsafe-inline|'unsafe-eval'/);assert.match(out,/<head><meta charset="utf-8"><meta data-riya-csp/);assert.equal(withPolicy(out),out);});
test('release preparation is reproducible and excludes personal routes and heavy data from shell',t=>{const opts=fixture(t);const first=prepare(opts);const second=prepare(opts);assert.deepEqual(first,second);const sitemap=read(join(opts.dir,'sitemap.xml'));assert.match(sitemap,/https:\/\/example\.github\.io\/repo\/play\/bot\//);assert.doesNotMatch(sitemap,/games\//);const sw=read(join(opts.dir,'sw.js'));const shell=JSON.parse(sw.match(/const SHELL = (.*);/)[1]);assert.ok(shell.includes(''));assert.ok(shell.includes('offline.html'));assert.ok(!shell.some(f=>f.startsWith('engine/')||f.startsWith('puzzle-data/')));writeFileSync(join(opts.dir,'_next/static/chunks/app.js'),'changed');assert.notEqual(prepare(opts).release,first.release);});
test('local preview cannot be accidentally indexed',t=>{const opts=fixture(t,'','http://localhost:3000');const report=prepare(opts);assert.equal(report.indexableRoutes,0);assert.match(read(join(opts.dir,'robots.txt')),/Disallow: \//);assert.doesNotMatch(read(join(opts.dir,'sitemap.xml')),/<loc>/);});
test('wrong canonical or oversized shell blocks release',t=>{const opts=fixture(t);const path=join(opts.dir,'play/bot/index.html');const original=read(path);writeFileSync(path,original.replace('/repo/play/bot/','/wrong/'));assert.throws(()=>prepare(opts),/canonical/);writeFileSync(path,original);writeFileSync(join(opts.dir,'_next/static/chunks/app.js'),Buffer.alloc(16_000_000));assert.throws(()=>prepare(opts),/15 MB/);});
test('brand icon files have correct dimensions, manifest is repository-relative',()=>{const m=JSON.parse(read('public/manifest.webmanifest'));assert.equal(m.start_url,'./');assert.equal(m.scope,'./');assert.equal(m.id,'./');assert.equal(m.display,'standalone');assert.ok(m.icons.some(i=>i.purpose==='maskable'));for(const i of m.icons){const png=readFileSync('public/'+i.src);const [w,h]=i.sizes.split('x').map(Number);assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);}});
test('worker allows scoped known GET assets, limits puzzle storage and waits to update',()=>{const sw=read('scripts/sw-template.js');assert.match(sw,/request.method !== 'GET'/);assert.match(sw,/url.origin === ROOT.origin/);assert.match(sw,/FILES.has\(path\)/);assert.match(sw,/keys.length - 24/);assert.doesNotMatch(sw,/self\.skipWaiting\(/);assert.match(sw,/name.startsWith\(NAMESPACE\)/);});

// Execute the generated service worker with a deterministic CacheStorage/Fetch
// model. Browser interoperability is separately checked in phase7-browser.
import vm from 'node:vm';
test('worker runtime handles offline and scoped updates without touching another app',async t=>{
 const opts=fixture(t);for(let i=0;i<30;i++)writeFileSync(join(opts.dir,`puzzle-data/shard-${i}.json`),JSON.stringify({i}));prepare(opts);
 const root='https://example.github.io/repo/',all=new Map(),handlers={},network=[];let online=true,claimed=false;
 const key=r=>typeof r==='string'?r:r.url;
 const fetch=async req=>{const u=key(req);network.push(u);if(!online)throw Error('offline');return new Response(u);};
 function cache(name){if(!all.has(name))all.set(name,new Map());const data=all.get(name);return {match:async r=>data.get(key(r))?.clone(),put:async(r,res)=>{data.set(key(r),res.clone())},delete:async r=>data.delete(key(r)),keys:async()=>[...data.keys()].map(url=>({url})),addAll:async rs=>{for(const r of rs)data.set(key(r),await fetch(r));}};}
 const caches={open:async n=>cache(n),keys:async()=>[...all.keys()],delete:async n=>all.delete(n)};
 cache('unrelated-app');cache('riya:/other/:old');cache('riya:/repo/:old');
 const self={registration:{scope:root},clients:{claim:async()=>{claimed=true}},addEventListener:(n,fn)=>{handlers[n]=fn}};
 vm.runInNewContext(read(join(opts.dir,'sw.js')),{self,caches,fetch,URL,Request,Response,Headers,console});
 async function life(name){let pending;handlers[name]({waitUntil:p=>{pending=p}});await pending;}
 async function request(path,{mode='cors',method='GET',headers=new Headers()}={}){let pending;handlers.fetch({request:{url:new URL(path,root).href,mode,method,headers},respondWith:p=>{pending=p}});return pending?await pending:undefined;}
 await life('install');assert.ok(network.includes(root));assert.ok(!network.some(u=>u.includes('/engine/')||u.includes('/puzzle-data/')));
 await life('activate');assert.ok(claimed);assert.ok(all.has('unrelated-app'));assert.ok(all.has('riya:/other/:old'));assert.ok(!all.has('riya:/repo/:old'));
 assert.equal(await request('https://another.example/x'),undefined);assert.equal(await request('/another/'),undefined);assert.equal(await request('engine/test.wasm',{method:'POST'}),undefined);assert.equal(await request('engine/test.wasm',{headers:new Headers({Range:'bytes=0-1'})}),undefined);assert.equal(await request('private-api'),undefined);
 await request('play/bot/',{mode:'navigate'});await request('engine/test.wasm');for(let i=0;i<30;i++)await request(`puzzle-data/shard-${i}.json`);
 const shardCache=[...all.keys()].find(n=>n.endsWith(':puzzles'));assert.equal(all.get(shardCache).size,24);online=false;
 assert.equal(await (await request('',{mode:'navigate'})).text(),root);
 assert.equal(await (await request('play/bot/?bot=zenith',{mode:'navigate'})).text(),root+'play/bot/');
 assert.equal(await (await request('variants/',{mode:'navigate'})).text(),root+'offline.html');
 assert.equal(await (await request('engine/test.wasm')).text(),root+'engine/test.wasm');
 // Pages and engine files carry the isolation headers GitHub Pages can't send (multi-threaded engine).
 for(const [path,mode] of [['play/bot/','navigate'],['engine/test.wasm','cors']]){const r=await request(path,{mode});assert.equal(r.headers.get('cross-origin-opener-policy'),'same-origin');assert.equal(r.headers.get('cross-origin-embedder-policy'),'require-corp');}
 assert.equal((await request('puzzle-data/shard-0.json')).status,503);
 assert.equal(await (await request('puzzle-data/shard-29.json')).text(),root+'puzzle-data/shard-29.json');
});
