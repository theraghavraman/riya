// Full production browser acceptance. Runs on the actual Pages export, not fixtures.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {existsSync} from 'node:fs';
if(existsSync('.env'))process.loadEnvFile('.env');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const port=4187,base=process.env.NEXT_PUBLIC_BASE_PATH??'',site=`http://127.0.0.1:${port}${base}`;
const server=spawn(process.execPath,['scripts/serve-static.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']});let browser;
try {
 for(let i=0;i<100;i++){try{if((await fetch(site+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch();const context=await browser.newContext({viewport:{width:360,height:800},isMobile:true,hasTouch:true});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy|violates the following|Refused to execute|Refused to load/i.test(m.text()))errors.push(m.text());});
 await page.goto(site+'/');await page.getByRole('heading',{name:'A new way to play chess.'}).waitFor();
 const manifest=await (await context.request.get(site+'/manifest.webmanifest')).json();assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'./');
 assert.equal(await page.locator('link[rel=manifest]').getAttribute('href'),`${base}/manifest.webmanifest`);
 await page.locator('summary').filter({hasText:'Menu'}).click();await page.getByRole('navigation',{name:'Mobile main'}).getByRole('link',{name:'Install',exact:true}).click();await page.waitForURL('**/install/');await page.waitForFunction(()=>document.querySelector('[data-testid=pwa-status]')?.textContent?.includes('Offline cache is available'),{}, {timeout:120000});
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:120000});
 assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.ready).scope),site+'/');
 for(const width of [320,360,390,768]){await page.setViewportSize({width,height:844});for(const route of ['','install/','privacy/','play/bot/','puzzles/','variants/','analysis/','settings/']){await page.goto(site+'/'+route);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`Overflow: ${width} ${route}`);}}
 await page.goto(site+'/install/');await page.reload();await page.waitForFunction(()=>document.querySelector('[data-testid=pwa-status]')?.textContent?.includes('Offline cache is available'),{}, {timeout:120000});
 await page.evaluate(()=>localStorage.setItem('riya-phase7-test','preserved'));
 // Known uncached route falls back; home and a previously opened document survive offline.
 await context.setOffline(true);await page.goto(site+'/');await page.getByRole('heading',{name:'A new way to play chess.'}).waitFor();await page.goto(site+'/install/');await page.getByRole('heading',{name:'Install Riya',exact:true}).waitFor();
 await page.goto(site+'/variants/bughouse/');await page.getByRole('heading',{name:"You're offline."}).waitFor();assert.equal(await page.evaluate(()=>localStorage.getItem('riya-phase7-test')),'preserved');
 await context.setOffline(false);await page.goto(site+'/play/bot/');await page.getByRole('heading').first().waitFor();assert.deepEqual(errors,[]);
 console.log('PASS manifest and scope, offline home/visited route/fallback, local data preservation, mobile navigation and CSP');
} finally {if(browser)await browser.close();server.kill();if(server.exitCode===null&&server.signalCode===null)await once(server,'exit').catch(()=>{});}
