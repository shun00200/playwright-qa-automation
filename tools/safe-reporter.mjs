import { mkdirSync, writeFileSync } from 'node:fs';
import { relative, isAbsolute } from 'node:path';

// Only this explicit field list is safe to upload. Raw errors, attachments,
// URLs, stack traces, environment variables, and machine paths are omitted.
export default class SafeReporter {
  records = [];

  onTestEnd(test, result) {
    const path = relative(process.cwd(), test.location.file).replaceAll('\\', '/');
    const safePath = !isAbsolute(path) && !path.startsWith('../') ? path : '(outside project)';
    const caseId = /^E2E-\d+/.exec(test.title)?.[0] ?? 'unidentified';
    this.records.push({ caseId, file: safePath, status: result.status, durationMs: result.duration });
    process.stdout.write(`[${result.status}] ${caseId} ${safePath}\n`);
  }

  onError() {
    process.stdout.write('Test runner error. Inspect the local HTML report for details.\n');
  }

  onStdOut() {}
  onStdErr() {}

  onEnd(result) {
    const summary = { schemaVersion: 1, status: result.status, tests: this.records };
    mkdirSync('artifacts/public', { recursive: true });
    writeFileSync('artifacts/public/test-summary.json', `${JSON.stringify(summary, null, 2)}\n`);
    process.stdout.write(`E2E run: ${result.status}; ${this.records.length} test(s).\n`);
  }

  printsToStdio() { return true; }
}
