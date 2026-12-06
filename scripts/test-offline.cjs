// Dependency-free test execution for the clock, UCI client and bot strategies.
// Requires TypeScript installed globally or TYPESCRIPT_PATH pointing at it.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execSync } = require('node:child_process');
let ts;
try { ts = require(process.env.TYPESCRIPT_PATH || 'typescript'); }
catch { ts = require(path.join(execSync('npm root -g', {encoding:'utf8'}).trim(), 'typescript')); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-unit-'));
const root = path.resolve(__dirname, '..');
try {
  for (const f of ['src/lib/sitePaths.ts', 'src/lib/localStorageStore.ts', 'tests/local-storage.test.ts', 'src/engine/StockfishClient.ts', 'src/engine/botMove.ts', 'src/game/ChessClock.ts', 'src/lib/bots.ts', 'src/lib/timeControls.ts', 'tests/engine.test.ts', 'tests/clock.test.ts']) {
    const dest = path.join(tmp, f.replace(/\.ts$/, '.js'));
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.writeFileSync(dest, ts.transpileModule(fs.readFileSync(path.join(root,f),'utf8'), {compilerOptions: {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText);
  }
  const result = spawnSync(process.execPath, ['--test',path.join(tmp,'tests/engine.test.js'),path.join(tmp,'tests/clock.test.js'),path.join(tmp,'tests/local-storage.test.js')], {stdio:'inherit'});
  process.exitCode = result.status ?? 1;
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
