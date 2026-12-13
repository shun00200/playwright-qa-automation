import { test as base, expect } from '@playwright/test';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { appDir } from '../../scripts/target-path.mjs';

// Server code belongs to the application repository, not this QA repository.
const { createAppServer } = await import(pathToFileURL(resolve(appDir, 'server.mjs')).href);

export const test = base.extend({
  baseURL: async ({}, use) => {
    await mkdir('artifacts/e2e-state', { recursive: true });
    const dataDir = await mkdtemp('artifacts/e2e-state/run-');
    const server = createAppServer({ dataDir });
    try {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Test server did not start.');
      const baseURL = `http://127.0.0.1:${address.port}`;
      // Freeze QA inputs independently from future changes to the app demo seed.
      const workspace = JSON.parse(await readFile('fixtures/purchasing.json', 'utf8'));
      const response = await fetch(`${baseURL}/api/workspace`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }),
      });
      if (!response.ok) throw new Error('QA fixture initialization failed.');
      await use(baseURL);
    } finally {
      if (server.listening) {
        const closed = once(server, 'close');
        server.close();
        server.closeAllConnections();
        await closed;
      }
      await rm(dataDir, { recursive: true, force: true });
    }
  },
});
export { expect };
