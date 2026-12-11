import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { policy, PRIVATE_ROUTES, resolveSite } from './prepare-launch.mjs';
if (existsSync('.env')) process.loadEnvFile('.env');
const base=process.env.NEXT_PUBLIC_BASE_PATH??'';
const site=resolveSite(base,process.env.NEXT_PUBLIC_SITE_URL);
const read=f=>readFileSync(join('out',f),'utf8');
const report=JSON.parse(read('launch-report.json'));
assert.equal(report.basePath,base);assert.equal(report.siteRoot,site.root);
assert.ok(report.precacheBytes<=report.limits.precacheBytes);assert.ok(report.staticJavaScriptBytes<=report.limits.staticJavaScriptBytes);
const routes=['','about/','analysis/','competitions/','games/','notifications/','play/bot/','play/online/','puzzles/','puzzles/daily/','puzzles/duel/','puzzles/sprint/','puzzles/stats/','puzzles/themes/','settings/','variants/','install/','privacy/','learn/','learn/openings/','train/','train/coordinates/','train/knight/','train/openings/','train/endgames/','train/editor/','profile/',...['chess960','three-check','king-of-the-hill','crazyhouse','atomic','antichess','horde','racing-kings','duck-chess','fog-of-war','bughouse','four-player'].map(x=>`variants/${x}/`)];
assert.equal(report.routeCount,routes.length);
const sitemap=read('sitemap.xml'),titles=new Set(),descriptions=new Set();
for(const route of routes){
 const html=read(route+'index.html');
 const tag=html.match(/<meta data-riya-csp="1"[^>]*>/)?.[0];assert.ok(tag?.includes(`content="${policy(html)}"`),`Wrong CSP: ${route}`);
 assert.ok(html.includes(`href="${site.root}${route}"`),`Missing canonical: ${route}`);
 assert.ok(html.includes(`href="${base}/manifest.webmanifest"`),`Missing manifest: ${route}`);
 const title=html.match(/<title>([^<]+)<\/title>/)?.[1];assert.ok(title&&!titles.has(title),`Missing or duplicate title: ${route}`);titles.add(title);
 const desc=html.match(/<meta name="description" content="([^"]+)"/)?.[1];assert.ok(desc&&!descriptions.has(desc),`Missing or duplicate description: ${route}`);descriptions.add(desc);
 assert.match(html,/property="og:image"/);assert.match(html,/name="twitter:card"/);
 assert.equal(sitemap.includes(`<loc>${site.root}${route}</loc>`),site.publicSite&&!PRIVATE_ROUTES.has(route));
}
const manifest=JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.id,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.scope,'./');assert.equal(manifest.display,'standalone');
for(const icon of manifest.icons){const data=readFileSync(join('out',icon.src));const [w,h]=icon.sizes.split('x').map(Number);assert.equal(data.readUInt32BE(16),w);assert.equal(data.readUInt32BE(20),h);}
assert.match(read('robots.txt'),site.publicSite?/Sitemap: https:\/\//:/Disallow: \//);
assert.match(read('sw.js'),new RegExp(report.release));assert.match(read('offline.html'),/You're offline/);
assert.ok(!read('sw.js').includes('__RELEASE__'));assert.ok(existsSync('out/.nojekyll'));
console.log(`Launch checks passed: ${routes.length} route documents, unique titles/descriptions, manifest icons, sitemap, CSP and budgets.`);
