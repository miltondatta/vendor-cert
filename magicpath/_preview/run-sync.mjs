// Runs sync-all.sh with Git Bash on Windows (a plain `bash` there may be WSL), or with bash elsewhere.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let bash = 'bash';
if (process.platform === 'win32') {
  const exec = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(); // …/Git/mingw64/libexec/git-core
  const candidates = [resolve(exec, '../../../bin/bash.exe'), resolve(exec, '../../../usr/bin/bash.exe')];
  const found = candidates.find((p) => existsSync(p));
  if (!found) { console.error('Git Bash not found. Install Git for Windows, or run sync-all.sh from a Git Bash prompt.'); process.exit(1); }
  bash = found;
}
const r = spawnSync(bash, [join(here, 'sync-all.sh')], { stdio: 'inherit' });
process.exit(r.status ?? 1);
