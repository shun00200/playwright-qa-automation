import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const qaRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const target = JSON.parse(readFileSync(resolve(qaRoot, 'target-app.json'), 'utf8'));
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(target.repository) || !/^[a-f0-9]{40}$/.test(target.commit)) {
  throw new Error('Invalid pinned application reference.');
}
// The override is for testing an application PR in the application repository CI.
export const appDir = resolve(qaRoot, process.env.QA_TARGET_APP_DIR || '.target-app');
