import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import SafeReporter from '../tools/safe-reporter.mjs';

test('公開用サマリーは相対パスと許可フィールドだけを保存する', async (t) => {
  await mkdir('artifacts/safety-check', { recursive: true });
  const sandbox = await mkdtemp('artifacts/safety-check/run-');
  const originalCwd = process.cwd();
  const output = [];
  t.mock.method(process.stdout, 'write', (chunk) => { output.push(String(chunk)); return true; });
  try {
    process.chdir(sandbox);
    const reporter = new SafeReporter();
    const privateDiagnostic = 'diagnostic payload must stay local';
    reporter.onTestEnd({
      title: 'E2E-001: static case title',
      location: { file: join(process.cwd(), 'tests/e2e/persistence.spec.ts') },
    }, {
      status: 'failed', duration: 120,
      errors: [{ message: privateDiagnostic, stack: process.cwd() }],
      attachments: [{ name: 'trace', path: join(process.cwd(), 'test-results/trace.zip') }],
      stdout: [privateDiagnostic],
    });
    reporter.onStdOut(privateDiagnostic);
    reporter.onStdErr(privateDiagnostic);
    reporter.onError(new Error(privateDiagnostic));
    reporter.onEnd({ status: 'failed' });
    const raw = await readFile('artifacts/public/test-summary.json', 'utf8');
    assert.deepEqual(JSON.parse(raw), {
      schemaVersion: 1,
      status: 'failed',
      tests: [{ caseId: 'E2E-001', file: 'tests/e2e/persistence.spec.ts', status: 'failed', durationMs: 120 }],
    });
    assert.equal(raw.includes(process.cwd()), false);
    assert.equal(raw.includes(privateDiagnostic), false);
    assert.equal(output.join('').includes(process.cwd()), false);
    assert.equal(output.join('').includes(privateDiagnostic), false);
  } finally {
    process.chdir(originalCwd);
    await rm(sandbox, { recursive: true, force: true });
  }
});
