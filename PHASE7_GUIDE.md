# Riya v0.7.0 — Phase 7: Launch Ready

**Status:** Source implementation delivered; production verification and publication pending. This is a source package, not a prebuilt site. Phase 3 remains intentionally skipped. Existing Phase 1/2/4/5/6 game logic, original 3D board, local storage namespace and GPL-3.0-only licence are retained. There are no new npm dependencies.

## 1. What changed

| Area | Implementation |
|---|---|
| SEO | Per-route metadata, canonical site URL, Open Graph/Twitter image, public-route sitemap, robots.txt, noindex for settings, saved games, notices and puzzle statistics. Local previews are noindex. |
| Security | A post-export hash-based CSP for each HTML document; same-origin resource restrictions, no unsafe-inline scripts, WebAssembly exception, no-referrer policy. Dependency audit gate. Preview-only HTTP headers. |
| Performance | Disable speculative global navigation prefetching, lazy-load the optional 2D board, skip sound preloading when muted, avoid repeated FEN parsing on clicks. Generate a compressed/uncompressed JS report and enforce a 15 MB precache / 8 MB raw static JS ceiling. These are conservative build budgets, not measured Core Web Vitals. |
| Mobile and accessibility | Compact native disclosure navigation, focusable skip link, larger common controls, safe-area support, 16px mobile form controls, scroll-friendly read-only boards and existing reduced-motion behavior. Interactive chess squares necessarily scale with board size. |
| PWA | Install page, manifest, original 192/512px icons, 180px Apple icon, separate maskable icon, scoped service worker, offline fallback and bounded puzzle cache. |
| Branding and privacy | Original Riya mark reused in the header, favicon, installation icons and social preview. Added privacy/local-data page. No tracking SDK or app backend added. |
| Deploy | Phase 7 GitHub Pages workflow retains all earlier engine, puzzle, variant and source-publication gates. Adds production audit, launch checks and dedicated browser acceptance. |

## 2. Build and inspect locally

Use Node.js 22.15+ and npm. From the inner `chess-platform/` folder:

```sh
npm ci
npm run puzzles:sample
npm run dev
```

Dev mode deliberately does not register a service worker. For install/offline testing, stop dev mode and run:

```sh
npm run build
npm start
```

Visit http://localhost:3000/ and `/install/`. Localhost is a secure-context exception for service workers. For the repository-path case, use identical values for the build and preview commands (example):

```sh
export NEXT_PUBLIC_BASE_PATH=/chess-platform
export NEXT_PUBLIC_SITE_URL=http://localhost:3000/chess-platform
npm run build
npm start
```

Open http://localhost:3000/chess-platform/. Use shell environment variables or `.env` for export and preview; do not configure a different base path in `.env.local`. The Pages workflow sets both variables from configure-pages. For a real public URL, HTTPS is required. The `NEXT_PUBLIC_SITE_URL` may be the origin or full project URL; the repository prefix is included exactly once. A wrong path fails the build. Do not enter API keys or secrets in `NEXT_PUBLIC_*` variables.

`npm run build` runs Next's static export and then `scripts/prepare-launch.mjs`. The latter generates `out/sitemap.xml`, `out/robots.txt`, `out/sw.js`, `out/offline.html`, `out/launch-report.json` and injects the CSP into the HTML. Do not run bare `next build` for distribution. The generated `out/` is not part of this source zip.

## 3. PWA installation and offline behavior

Use the new Install link. Android and supported desktop browsers may offer an Install button; iOS Safari users use Share > Add to Home Screen. Desktop and mobile availability depends on the OS/browser. The manifest ID, scope, shortcuts and icons are relative to the project base. The service worker registers only in production in a secure context.

After a successful online visit, the home document, fallback and static framework assets are precached. It does not download 100,000 puzzles or both game engines on first install. The worker caches known static documents and resources on demand, uses network-first for HTML and most unversioned assets, caches hashed static chunks and fetched puzzle shards, and retains at most 24 puzzle shards. The full catalog is not promised offline. Reload a previously visited route to use it offline; the browser may evict caches. New routes, uncached files and external links require internet access. The offline fallback offers a link to the correct project home. Games, preferences and local progress are not kept in the service-worker cache and are never cleared by release updates.

A new worker waits until existing controlled windows close, rather than interrupting an in-progress game. Finish/export a game before closing Riya tabs or windows. On the Install page an available waiting update is indicated. Do not distribute a service worker with broad scope or point to a different repository. A changed domain/path is a different storage namespace; export your data first.

## 4. Security boundaries

The production HTML CSP permits self-hosted scripts and exact hashes of emitted inline scripts. It intentionally permits inline **styles**, as the chessboard and dynamic visual controls need them, and the `wasm-unsafe-eval` token for WebAssembly. It restricts frames, objects, form targets and third-party resource loading. The browser's meta CSP is not equivalent to a server HTTP CSP. `frame-ancestors`, HSTS, X-Frame-Options and other response-header controls cannot be configured by this repository on GitHub Pages; local preview sends X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy. If those protections are a requirement on the public site, use a static host/CDN with configurable HTTP headers and verify its actual responses. GitHub Pages HTTPS must be enabled; check the live headers rather than assuming preview headers carry over.

`npm run audit:production` fails on high/critical advisories reported for production dependencies. It is not a penetration test or guarantee of safety. Verify any reported issues, do not blindly disable the gate or force upgrades. Browser storage is device-local, not encrypted by this application; people with access to the browser profile may be able to read it. Puzzle answers are static public files and are not suitable for ranked online anti-cheat. Privacy page is an implementation disclosure, not a jurisdiction-specific legal opinion. Review the hosting provider's policy and legal obligations before public distribution.

## 5. Production deploy (existing GitHub Pages repository)

1. Back up the current branch; preserve `.git`, repository settings, project URL, Pages path, and the existing `ENGINE_SOURCE_URL` and `VARIANT_SOURCE_URL` Actions variables. Extract the inner `chess-platform/` contents into the existing repository root; review the diff. Do not replace `.git` or commit `node_modules`, `.env` or `out/`.
2. Ensure the repository is public, Pages source is GitHub Actions, and HTTPS is enabled. Follow `SOURCE_PUBLICATION.md`; matching complete corresponding Stockfish and variant-engine source downloads must be verified and publicly reachable. No source-licence gate was removed.
3. Commit and push, or run **Verify and deploy Riya Phase 7** on `main`. The workflow installs dependencies, imports 100,000 eligible puzzles, audits production dependencies, runs `verify:phase7` (including the existing Phase 6 chain), runs all six browser acceptance suites, checks public source links and uploads the tested static `out/` artifact. A failed gate blocks deploy.
4. Review `launch-report.json` from the artifact or deployed project (route count, precache bytes, static JS bytes and gzip bytes). Only call the site launch-ready after all workflow and manual checks pass.

Equivalent local release gates (requires dependency installation, network access to the puzzle source, real engine assets and Playwright):

```sh
npm ci
npm run audit:production
npm run puzzles:import
npm run verify:phase7
npm run test:browser
npm run test:puzzle-browser
npm run test:variant-browser
npm run test:phase5-browser
npm run test:phase6-browser
npm run test:phase7-browser
```

For public distribution also run `npm run release:check` with the real corresponding-source URLs. The workflow installs Playwright separately. An optional fixture browser test (`python tests/phase7-fixture-browser.py`) uses Python Playwright + Chromium; it is not a substitute for the real app suite. See the recorded environment block in the test log.

## 6. Manual launch checklist

- [ ] GitHub Actions completed, including 100k puzzle data, real engines, all browser suites, audit and complete source publication.
- [ ] Open the actual HTTPS Pages URL; no 404s, missing assets, runtime errors or CSP violations. Check desktop Chrome, Edge, Firefox and Safari; at least one real Android and one real iPhone/iPad.
- [ ] Play/finish a bot game, save/export PGN, play daily/rated puzzles, run analysis, test 2D/3D switches, Bughouse, Four-Player and other variants. Verify saved history from the previous release remains available on the unchanged site URL.
- [ ] Verify menu keyboard focus, 320/360/390/768px layouts, touch input, text zoom, dark mode, iOS safe areas and keyboard navigation. Evaluate accessibility with actual devices; no WCAG certification is claimed.
- [ ] Install using the browser's actual install flow, launch in standalone mode, visit a game route while online, disconnect and test home, previously opened routes and fallback. Confirm recovery online and updates do not wipe local history.
- [ ] View source on representative routes; verify canonical, metadata, OG image preview, correct manifest URL, icon and sitemap. Submit the actual `https://.../repository/sitemap.xml` in Google Search Console after verifying ownership. For a GitHub project subpath, `robots.txt` at that subpath is not the origin-level robots file; manage the origin's robots.txt separately if you control it. No search ranking is promised.
- [ ] Test Lighthouse on the actual production URL with mobile throttling, inspect LCP/INP/CLS, bundle report and console. Field performance is not established by a static size budget. Review live headers/security/privacy and licences.
- [ ] If deployment fails, use the last passing commit/re-run the previous successful workflow. Keep the same site URL and avoid clearing browser data to preserve progress. If reverting to a release without a worker, existing clients may retain the Phase 7 worker until manually unregistering/clearing only the worker and cache in DevTools; do not clear local storage unless the user chooses to remove their saved progress.

## 7. Verification in this environment

109 automated dependency-independent checks passed (9 launch tests, 100 earlier checks). The new generated service worker was exercised in a Node VM with a controlled CacheStorage and Fetch model (including cache limits, offline fallback, network exclusion and scoped update cleanup). 111 TS/TSX files were syntactically transpiled without errors. Full semantic typechecking was not possible. `npm ci` failed because registry DNS could not resolve; no real Next production build, npm audit, live engine verification or full browser acceptance has run. Chromium was also blocked from local fixture navigation by administrator policy. These are recorded failures/limitations, not a certification. Source implementation is complete for the chosen static architecture; actual release is pending successful build, device checks and deployment.
