// Install the pinned, unmodified engine as a separate browser Web Worker.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const release = JSON.parse(readFileSync(join(root, "src/data/engine-release.json"), "utf8"));
const sha256 = data => createHash("sha256").update(data).digest("hex");

export function installEngine(pkgDir, outDir) {
  const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  if (pkg.version !== release.packageVersion) throw new Error(`Expected Stockfish ${release.packageVersion}, got ${pkg.version}`);
  // Two builds of the same lite engine: single-threaded (works everywhere) and
  // multi-threaded (used when the page is cross-origin isolated; see sw-template.js).
  const names = [release.script, release.wasm, release.threadedScript, release.threadedWasm];
  const dir = [join(pkgDir, "bin"), pkgDir, join(pkgDir, "src")]
    .find(d => names.every(name => existsSync(join(d, name))));
  if (!dir) throw new Error("Pinned Stockfish JavaScript and WASM pair missing (both the single- and multi-threaded lite builds are required).");
  const licence = ["Copying.txt", "COPYING.txt", "COPYING", "LICENSE"].map(f => join(pkgDir, f)).find(existsSync);
  if (!licence) throw new Error("Stockfish licence text missing.");
  const licenseBytes = readFileSync(licence);
  if (!/GNU GENERAL PUBLIC LICENSE[\s\S]*Version 3/i.test(licenseBytes.toString())) throw new Error("Expected GNU GPL version 3 licence text.");
  const files = {};
  for (const [script, wasmName] of [[release.script, release.wasm], [release.threadedScript, release.threadedWasm]]) {
    const js = readFileSync(join(dir, script));
    const wasm = readFileSync(join(dir, wasmName));
    if (!js.length || wasm.length <= 8 || !wasm.subarray(0, 8).equals(Buffer.from([0,97,115,109,1,0,0,0]))) throw new Error(`Invalid or empty engine asset: ${script}`);
    files[script] = js;
    files[wasmName] = wasm;
  }
  // Validate all required inputs before writing output. Preserve binary bytes.
  files["COPYING.txt"] = licenseBytes;
  const manifest = {
    ...release, npmGitHead: pkg.gitHead ?? null, licence: "GPL-3.0",
    files: Object.fromEntries(Object.entries(files).map(([name, bytes]) => [name, {bytes: bytes.length, sha256: sha256(bytes)}])),
  };
  mkdirSync(outDir, {recursive: true});
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(outDir, name), bytes);
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  writeFileSync(join(outDir, "SOURCE.txt"), [
    `Stockfish.js ${release.packageVersion} (Stockfish 19, lite WASM: ${release.script} single-threaded and ${release.threadedScript} multi-threaded)`,
    "GPL v3; see COPYING.txt. The worker is a separate program communicating over UCI.",
    `Upstream release: ${release.releaseUrl}`,
    `Matching release source: ${release.sourceUrl} (release commit ${release.commitPrefix})`,
    `Original Stockfish project: ${release.upstreamUrl}`,
    "See manifest.json for the SHA-256 hashes of the installed, unmodified assets.",
    "For public distribution, the complete corresponding source (including build instructions, scripts and matching NNUE files) must be available through the About page. These upstream references alone are not a certification of completeness.",
    ""
  ].join("\n"));
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const require = createRequire(import.meta.url);
  const pkgDir = dirname(require.resolve("stockfish/package.json"));
  const manifest = installEngine(pkgDir, join(root, "public/engine"));
  console.log(`[copy-engine] Installed Stockfish ${manifest.packageVersion}; recorded SHA-256 hashes.`);
}
