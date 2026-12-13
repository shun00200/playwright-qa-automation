import { spawn } from 'node:child_process';
import { mkdirSync, createWriteStream } from 'node:fs';

const args = process.argv.slice(2);
const installing = args[0] === 'install';
const env = {
  ...process.env,
  PLAYWRIGHT_BROWSERS_PATH: '.cache/ms-playwright',
  PLAYWRIGHT_SKIP_BROWSER_GC: '1',
};
// Isolate browser binaries from other projects and never collect their caches.
// Installation logs may contain runtime paths, so keep them local and ignored.
if (installing) mkdirSync('artifacts', { recursive: true });
const log = installing ? createWriteStream('artifacts/browser-install.log') : undefined;
const child = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', ...args], {
  env,
  stdio: installing ? ['ignore', 'pipe', 'pipe'] : 'inherit',
});
if (log) {
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  console.log('Installing project-local Chromium.');
}
child.on('error', () => {
  log?.end();
  console.error('Playwright could not start. Run npm ci first.');
  process.exitCode = 1;
});
child.on('close', (code) => {
  log?.end();
  if (installing) console.log(code === 0 ? 'Chromium installation completed.' : 'Installation failed; inspect artifacts/browser-install.log locally.');
  process.exitCode = code ?? 1;
});
