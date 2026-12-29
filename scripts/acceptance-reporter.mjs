// Node 24 test events distinguish genuine passes from diagnostics and application logs.
import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { inspect } from 'node:util';

export default async function* report(events) {
  const passed = [];
  let summary;
  for await (const { type, data } of events) {
    if (type === 'test:pass' && !data.skip && !data.todo) {
      passed.push([relative(process.cwd(), data.file).replaceAll('\\', '/'), data.name]);
    } else if (type === 'test:summary') {
      // In --test mode the final summary follows the per-file summaries.
      summary = data;
    } else if (type === 'test:fail') {
      yield data.name + ' ' + inspect(data.details.error, { depth: 4 }) + '\n';
    } else if (type === 'test:diagnostic' && /^(STEP10 |10,000 rows|TC-14 |Overview p95)/.test(data.message)) {
      yield 'ℹ ' + data.message + '\n';
    }
  }
  writeFileSync(process.env.LEDGER_TEST_RESULT, JSON.stringify({ passed, summary, args: process.argv.slice(2) }),
    { flag: 'wx' });
}
