import assert from 'node:assert/strict';

// Called only by the ingestion harness with its disposable database and local API.
export async function benchmark(t, { file, owner, reader, request, download }) {
  const periods = ['2026-Q3', '2026-Q4'];
  for (const [i, reportingPeriod] of periods.entries()) {
    const csv = 'externalTxnId,txnDate,vendorName,description,rawAmount,taxAmount,currency\n' +
      Array.from({ length: 15000 }, (_, n) => [
        'SCALE-' + i + '-' + n, i ? '2026-10-10' : '2026-07-10', 'Supplier ' + n % 100,
        n < 100 ? 'Unallocated' : n % 2 ? 'Freight' : 'Packaging', 110 + n % 10, 10, 'INR',
      ].join(',')).join('\n');
    const { data } = await file(csv, 'period-' + i + '.csv', 201, owner, reportingPeriod);
    assert.equal(data.summary.calculatedRows, 14900);
    assert.equal(data.summary.needsReviewRows, 100);
  }
  const queue = '/ledger/transactions?calculationStatus=NEEDS_REVIEW';
  const rows = (await request(owner, queue + '&reportingPeriod=2026-Q3&limit=100', 200)).data;
  assert.equal(rows.length, 100);
  const body = { action: 'CATEGORIZE', mappedCategory: 'PACKAGING', decisionReason: 'INVOICE_VERIFIED',
    txnIds: rows.map(r => r._id), versions: rows.map(r => r.updatedAt) };
  const bulk = '/ledger/transactions/bulk-review';
  const { previewId } = (await request(owner, bulk + '/preview', 200, 'POST', body)).data;
  await request(owner, bulk, 200, 'POST', { ...body, previewId });
  const lists = ['/ledger/transactions', '/ledger/batches', queue, '/ledger/review-history'];
  for (const path of lists) {
    const prefix = path + (path.includes('?') ? '&' : '?') + 'limit=';
    for (const limit of [25, 100]) {
      const { meta, data } = await request(reader, limit === 25 ? path : prefix + limit, 200);
      assert.equal(meta.pagination.limit, limit);
      assert.equal(data.length, Math.min(limit, meta.pagination.total));
    }
    await request(reader, prefix + '101', 400);
  }
  const missed = [];
  for (const path of [...lists, '/analytics/overview', '/analytics/hotspots/categories',
    '/analytics/hotspots/vendors', '/analytics/comparison?baseline=2026-Q3&comparison=2026-Q4',
    '/analytics/export/preview']) {
    const times = [];
    for (let i = 0; i <= 20; i++) {
      const start = performance.now();
      const { data } = await request(reader, path, 200);
      if (i) times.push(performance.now() - start);
      if (path === '/analytics/overview') assert.equal(data.ledgerHealth.totalTransactions, 30000);
      if (path === '/analytics/export/preview') assert.equal(data.metrics.pendingReview, 100);
    }
    const p95 = times.sort((x, y) => x - y)[18];
    t.diagnostic('STEP10 ' + path + ' p95 ' + p95.toFixed(1) + ' ms');
    if (p95 >= 500) missed.push(path);
  }
  for (const format of ['csv', 'json', 'zip']) {
    const start = performance.now();
    const bytes = await download(reader, '/analytics/export?format=' + format);
    t.diagnostic('STEP10 ' + format + ' ' + bytes.length + ' bytes ' + (performance.now() - start).toFixed(1) + ' ms');
    if (format === 'json') assert.equal(JSON.parse(bytes).transactions.length, 30000);
  }
  assert.deepEqual(missed, [], 'Read endpoints at or above 500 ms p95');
}
