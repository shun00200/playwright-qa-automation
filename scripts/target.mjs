import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, openSync, closeSync, appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { qaRoot, appDir, target } from './target-path.mjs';

mkdirSync(resolve(qaRoot, 'artifacts'), { recursive: true });
const logPath = resolve(qaRoot, 'artifacts/target-setup.log');
const git = (args) => execFileSync('git', args, { cwd: appDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function run(command, args, cwd) {
  const fd = openSync(logPath, 'a');
  let result;
  try { result = spawnSync(command, args, { cwd, stdio: ['ignore', fd, fd] }); }
  finally { closeSync(fd); }
  if (result.status !== 0) throw new Error('Target setup command failed.');
}
try {
  const action = process.argv[2];
  if (!['fetch', 'prepare', 'build'].includes(action)) throw new Error('Unknown target command.');
  if (action === 'fetch') {
    if (process.env.QA_TARGET_APP_DIR) throw new Error('Remove the target override before fetching.');
    mkdirSync(appDir, { recursive: true });
    if (!existsSync(resolve(appDir, '.git'))) {
      run('git', ['init', '--quiet'], appDir);
      run('git', ['remote', 'add', 'origin', `https://github.com/${target.repository}.git`], appDir);
    }
    if (git(['remote', 'get-url', 'origin']) !== `https://github.com/${target.repository}.git`) throw new Error('Unexpected application remote.');
    if (git(['status', '--porcelain'])) throw new Error('Application checkout has local changes.');
    run('git', ['fetch', '--quiet', '--depth=1', 'origin', target.commit], appDir);
    run('git', ['checkout', '--quiet', '--detach', target.commit], appDir);
    console.log(`Fetched ${target.repository} at ${target.commit}.`);
  } else {
    if (!existsSync(resolve(appDir, 'server.mjs'))) throw new Error('Application checkout is missing.');
    const actual = git(['rev-parse', 'HEAD']);
    if (!process.env.QA_TARGET_APP_DIR && actual !== target.commit) throw new Error('Application commit differs from target-app.json.');
    const packageName = JSON.parse(readFileSync(resolve(appDir, 'package.json'), 'utf8')).name;
    if (packageName !== 'univer-purchasing-workbench') throw new Error('Unexpected target application.');
    console.log(`Target application commit: ${actual}`);
    if (action === 'prepare') run('npm', ['ci', '--no-audit', '--no-fund'], appDir);
    run('npm', ['run', 'build', '--', '--logLevel', 'error'], appDir);
    console.log('Application build completed.');
  }
} catch {
  appendFileSync(logPath, 'Target setup failed. Check the pinned reference and local checkout.\n');
  console.error('Target setup failed. Run target:fetch and target:prepare; inspect artifacts/target-setup.log locally.');
  process.exitCode = 1;
}
