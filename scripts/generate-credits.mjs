// Builds src/data/licenses.json from the licence fields of our direct
// dependencies, so the Credits page never drifts from package.json.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, copyFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const root = JSON.parse(readFileSync("package.json", "utf8"));
const names = [
  ...Object.keys(root.dependencies ?? {}).map((n) => [n, "runtime"]),
  ...Object.keys(root.devDependencies ?? {}).map((n) => [n, "build"]),
];

function repoUrl(pkg) {
  const r = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  const url = r ?? pkg.homepage ?? `https://www.npmjs.com/package/${pkg.name}`;
  const normalized = url
    .replace(/^git\+/, "")
    .replace(/^git:\/\//, "https://")
    .replace(/^github:/, "https://github.com/")
    .replace(/\.git$/, "");
  return /^[\w.-]+\/[\w.-]+$/.test(normalized) ? `https://github.com/${normalized}` : normalized;
}

const out = [];
for (const [name, kind] of names) {
  try {
    const pkg = JSON.parse(readFileSync(join("node_modules", name, "package.json"), "utf8"));
    const license = typeof pkg.license === "string" ? pkg.license : pkg.license?.type ?? "See package";
    out.push({ name, version: pkg.version, license, url: repoUrl(pkg), kind });
  } catch {
    console.warn(`[credits] skipped ${name} (not installed)`);
  }
}
out.sort((a, b) => a.name.localeCompare(b.name));
mkdirSync(join("src", "data"), { recursive: true });
writeFileSync(join("src", "data", "licenses.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`[credits] wrote ${out.length} entries to src/data/licenses.json`);

// Full resolved dependency inventory (including transitive and optional packages).
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const inventory = Object.entries(lock.packages).filter(([path]) => path).map(([path, info]) => ({
  name: path.split("node_modules/").at(-1), version: info.version ?? "Unknown",
  licence: info.license ?? "Not recorded in lockfile; inspect upstream licence",
  path, optional: Boolean(info.optional), development: Boolean(info.dev),
}));
mkdirSync("public/credits", { recursive: true });
writeFileSync("public/credits/dependencies.json", JSON.stringify(inventory, null, 2) + "\n");
console.log(`[credits] wrote ${inventory.length} resolved dependency records`);

// Preserve the actual upstream notice files from installed packages, without
// redistributing their entire package contents. Missing notices are reported,
// not inferred from SPDX metadata; optional packages may not be installed.
const noticeDir = join("public", "credits", "notices");
rmSync(noticeDir, { recursive: true, force: true });
mkdirSync(noticeDir, { recursive: true });
const notices = inventory.map(entry => {
  const names = existsSync(entry.path) ? readdirSync(entry.path, { withFileTypes: true }) : [];
  const id = createHash("sha256").update(entry.path).digest("hex").slice(0, 20);
  const files = [];
  for (const file of names) {
    if (!file.isFile() || !/^(licen[cs]e|copying|notice|copyright|authors|ofl)([._ -]|$)/i.test(file.name)) continue;
    const name = file.name.replace(/[^A-Za-z0-9._-]/g, "_");
    mkdirSync(join(noticeDir, id), { recursive: true });
    copyFileSync(join(entry.path, file.name), join(noticeDir, id, name));
    files.push(`${id}/${name}`);
  }
  return {...entry, installed: existsSync(entry.path), noticeFiles: files};
});
writeFileSync(join(noticeDir, "index.json"), JSON.stringify(notices, null, 2) + "\n");
copyFileSync("LICENSE", join("public", "credits", "project-license.txt"));
console.log(`[credits] collected notices from ${notices.filter(n => n.noticeFiles.length).length} package locations`);
