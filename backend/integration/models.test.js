import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import * as models from '../src/models/index.js';

const { User, Organization, LedgerTransaction, LedgerBatch, AuditLog, OffsetRetirement,
  OffsetProject, CategoryMappingRule, EmissionFactor } = models;

test('local Docker replica set · model integration', async t => {
  // Never use the application URI or a shared test database.
  const name = 'ledger_test_' + randomUUID().replaceAll('-', '');
  const uri = 'mongodb://127.0.0.1:27018/' + name + '?replicaSet=rs0&directConnection=true';
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      assert.equal(mongoose.connection.name, name);
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  await t.test('all ten collections and 35 secondary indexes exist', async () => {
    const primary = await mongoose.connection.db.admin().command({ hello: 1 });
    assert.equal(primary.isWritablePrimary, true);
    assert.equal(primary.setName, 'rs0');
    await Promise.all(Object.values(models).map(Model => Model.init()));
    const names = (await mongoose.connection.db.listCollections().toArray()).map(c => c.name);
    assert.deepEqual(names.sort(), ['users', 'organizations', 'ledger_batches', 'ledger_transactions',
      'emission_factors', 'category_mapping_rules', 'offset_projects', 'offset_retirements', 'audit_logs', 'transaction_history'].sort());
    let count = 0;
    for (const Model of Object.values(models)) {
      const indexes = await Model.listIndexes();
      for (const [key, options] of Model.schema.indexes()) {
        const index = indexes.find(idx => JSON.stringify(idx.key) === JSON.stringify(key));
        assert.ok(index, Model.modelName + ' missing ' + JSON.stringify(key));
        assert.equal(Boolean(index.unique), Boolean(options.unique));
        count++;
      }
    }
    assert.equal(count, 35);
  });

  const org = await Organization.create({ name: 'Demo' });
  const organizationId = org._id;
  const account = { organizationId, fullName: 'Demo Admin', role: 'ORG_ADMIN',
    email: 'Demo@example.org', passwordHash: 'fixture' };
  const user = await User.create(account);
  const reportingPeriod = '2026-Q3';

  await t.test('case-insensitive email uniqueness and default hash projection', async () => {
    await assert.rejects(User.create({ ...account, email: 'demo@example.org' }), { code: 11000 });
    assert.equal((await User.findById(user._id).lean()).passwordHash, undefined);
  });

  await t.test('replayed fingerprints can be retained as excluded rows', async () => {
    const batch = await LedgerBatch.create({ organizationId, uploadedBy: user._id, reportingPeriod,
      batchCode: 'BATCH-1', fileName: 'demo.csv', excludeTax: true });
    const row = { organizationId, reportingPeriod, batchId: batch._id, rowFingerprint: 'c'.repeat(64),
      txnDate: new Date(), vendorName: 'Demo', vendorKey: 'demo', rawAmount: 1, cleanedAmount: 1 };
    await LedgerTransaction.create(row);
    await LedgerTransaction.create({ ...row, calculationStatus: 'EXCLUDED', isExcluded: true, exclusionReason: 'DUPLICATE_ROW' });
    assert.equal(await LedgerTransaction.countDocuments({ organizationId, rowFingerprint: row.rowFingerprint }), 2);
  });

  await t.test('factor basis cannot change on save and tenant rules retain scope', async () => {
    const factor = await EmissionFactor.create({ factorCode: 'EF-1', category: 'PACKAGING', region: 'IN',
      currencyOrUnit: 'INR', factorValueKgCo2e: 0.25, sourceName: 'Sample', version: 'v1', effectiveFrom: '2026-01-01' });
    factor.factorValueKgCo2e = 1;
    const locked = { code: 'FACTOR_VERSION_REQUIRED' };
    await assert.rejects(factor.save(), locked);
    await assert.rejects(EmissionFactor.updateOne({ _id: factor._id }, { factorValueKgCo2e: 1 }), locked);
    const previous = await EmissionFactor.findById(factor._id);
    previous.isActive = false;
    await previous.save();
    const next = await EmissionFactor.create({ factorCode: 'EF-2', category: 'PACKAGING', region: 'IN',
      currencyOrUnit: 'INR', factorValueKgCo2e: 1, sourceName: 'Sample', version: 'v2', effectiveFrom: '2026-07-01' });
    assert.equal(next.factorValueKgCo2e, 1);
    const saved = await EmissionFactor.findById(factor._id);
    assert.equal(saved.factorValueKgCo2e, 0.25);
    assert.equal(saved.isActive, false);
    const rule = await CategoryMappingRule.create({ organizationId, ruleName: 'Boxes',
      keywordsOrPattern: ['carton'], targetCategory: 'PACKAGING' });
    assert.ok(rule.organizationId.equals(org._id));
  });

  const project = await OffsetProject.create({ projectCode: 'PRJ-1', name: 'Solar', country: 'India',
    registry: 'SIMULATED_VERIFIED', projectType: 'CLEAN_ENERGY', vintageYear: 2025,
    pricePerTonne: 10, totalIssuedTonnes: 100, availableTonnes: 100 });
  const receipt = { organizationId, projectId: project._id, executedBy: user._id, retirementCode: 'RET-1',
    certificateSerial: 'CERT-1', reportingPeriod, tonnesRetired: 1, pricePerTonneSnapshot: 10,
    totalCost: 10, currency: 'INR', beneficiaryName: org.name, retiredAt: new Date() };
  const event = { organizationId, actorId: user._id, actorRole: user.role,
    targetCollection: 'offset_projects', targetId: project.id, actionType: 'PROJECT_CREATED' };

  for (const [Model, data, field] of [[AuditLog, event, 'actionType'], [OffsetRetirement, receipt, 'beneficiaryName']]) {
    await t.test('TC-23 ' + Model.modelName + ' rejects changes through model and document methods', async () => {
      const doc = await Model.create(data);
      const filter = { _id: doc._id };
      const change = { $set: { [field]: 'changed' } };
      const original = await Model.findById(doc._id).lean();
      doc[field] = 'changed';
      for (const mutate of [
        () => doc.save(), () => doc.deleteOne(), () => doc.updateOne(change),
        () => Model.updateOne(filter, change), () => Model.updateMany(filter, change),
        () => Model.findByIdAndUpdate(doc.id, change), () => Model.findOneAndReplace(filter, data),
        () => Model.replaceOne(filter, data), () => Model.deleteOne(filter), () => Model.deleteMany(filter),
        () => Model.findByIdAndDelete(doc.id), () => Model.bulkWrite([{ deleteOne: { filter } }]),
      ]) {
        await assert.rejects(async () => mutate(), { code: 'IMMUTABLE_RECORD', statusCode: 409 });
      }
      assert.deepEqual(await Model.findById(doc._id).lean(), original);
    });
  }
  await t.test('certificate and retirement references are independently unique', async () => {
    await assert.rejects(OffsetRetirement.create({ ...receipt, retirementCode: 'RET-2' }), { code: 11000 });
    await assert.rejects(OffsetRetirement.create({ ...receipt, certificateSerial: 'CERT-2' }), { code: 11000 });
  });
});
