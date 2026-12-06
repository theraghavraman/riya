"""Optional, dependency-independent Chromium fixture test for the generated PWA.
Requires Python playwright and a Chromium binary. Does not test the Next.js app.
Run from repository root: python tests/phase7-fixture-browser.py
"""
from pathlib import Path
import json, os, shutil, socket, subprocess, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

def run(base):
    with tempfile.TemporaryDirectory(prefix='riya-pwa-') as tmp:
        root=Path(tmp); out=root/'out'; out.mkdir()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
        site=f'http://127.0.0.1:{port}{base}/'
        def put(path,body):
            p=out/path; p.parent.mkdir(parents=True,exist_ok=True); p.write_text(body)
        for route in ('','install/','variants/'):
            put(route+'index.html',f'<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="{site}{route}"><meta name="robots" content="noindex"><script>window.validScript = true;</script></head><body><h1>Fixture {route or "home"}</h1></body></html>')
        put('_next/static/chunks/test.js','window.externalLoaded=true;')
        put('engine/test.wasm','fixture-not-a-real-engine')
        for i in range(30): put(f'puzzle-data/shard-{i}.json',json.dumps({'i':i}))
        put('puzzle-data/manifest.json','{}')
        shutil.copytree(ROOT/'public/brand',out/'brand');shutil.copy(ROOT/'public/manifest.webmanifest',out)
        env={**os.environ,'NEXT_PUBLIC_BASE_PATH':base,'NEXT_PUBLIC_SITE_URL':site,'PORT':str(port)}
        subprocess.run(['node',str(ROOT/'scripts/prepare-launch.mjs')],cwd=root,env=env,check=True)
        server=subprocess.Popen(['node',str(ROOT/'scripts/serve-static.mjs')],cwd=root,env=env,stdout=subprocess.DEVNULL)
        try:
            for i in range(100):
                try:
                    urllib.request.urlopen(site,timeout=.5).close();break
                except OSError: time.sleep(.05)
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),args=['--no-sandbox'])
                context=browser.new_context(); page=context.new_page();page.goto(site)
                assert page.evaluate('window.validScript') is True
                # A new arbitrary inline script is not in the release hash list.
                page.evaluate("""() => {const x=document.createElement('script');x.textContent='window.unapproved=true';document.head.append(x)}""")
                assert page.evaluate('window.unapproved === undefined')
                page.evaluate("""async () => {await navigator.serviceWorker.register('sw.js',{scope:'./'});await navigator.serviceWorker.ready;}""")
                page.wait_for_function('!!navigator.serviceWorker.controller')
                assert page.evaluate('navigator.serviceWorker.controller.scriptURL')==site+'sw.js'
                page.goto(site+'install/');assert page.locator('h1').inner_text()=='Fixture install/'
                page.evaluate("localStorage.setItem('saved-game','unchanged')")
                page.evaluate("""async () => {await caches.open('unrelated-app');for(let i=0;i<30;i++){const res=await fetch(`../puzzle-data/shard-${i}.json`);if(!res.ok)throw Error('shard');await res.json();}await fetch('../engine/test.wasm');}""")
                keys=page.evaluate("""async () => {const n=(await caches.keys()).find(x=>x.endsWith(':puzzles'));return (await (await caches.open(n)).keys()).length;}""")
                assert keys==24,keys
                context.set_offline(True)
                page.goto(site);assert page.locator('h1').inner_text()=='Fixture home';assert page.evaluate('window.validScript')
                assert page.evaluate("async()=> (await fetch('engine/test.wasm')).text()")=='fixture-not-a-real-engine'
                assert page.evaluate("async()=> (await fetch('puzzle-data/shard-0.json')).status") == 503
                assert page.evaluate("async()=> (await fetch('puzzle-data/shard-29.json')).json()") == {'i':29}
                page.goto(site+'install/');assert page.locator('h1').inner_text()=='Fixture install/'
                page.goto(site+'variants/');assert page.locator('h1').inner_text()=="You're offline."
                assert page.evaluate("localStorage.getItem('saved-game')")=='unchanged'
                assert page.evaluate("async()=> (await caches.keys()).includes('unrelated-app')")
                context.set_offline(False);page.goto(site+'variants/');assert page.locator('h1').inner_text()=='Fixture variants/'
                browser.close()
                print(f'PASS Chromium fixture {base or "/"}: scoped worker, approved script, blocked arbitrary script, 24-shard eviction, offline home/visited route/engine/fallback, preserved local storage and other cache')
        finally:
            server.terminate(); server.wait(timeout=10)

if __name__=='__main__':
    run('');run('/chess-platform')
