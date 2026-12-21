import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import * as models from '../src/models/index.js';
import { seedAdmin, SeedError } from '../src/seed/admin.js';
import { seedCatalog } from '../src/seed/catalog.js';
import projects from '../src/seed/offsetProjects.json' with { type: 'json' };

const { Organization, User, AuditLog, CategoryMappingRule, EmissionFactor, OffsetProject } = models;

test('local bootstrap is transactional, repeatable and preserves changes', async t => {
  const name = 'ledger_test_' + randomUUID().replaceAll('-', '');
  await mongoose.connect('mongodb://127.0.0.1:27018/' + name + '?replicaSet=rs0&directConnection=true',
    { serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    try {
      assert.equal(mongoose.connection.name, name);
      await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });
  await Promise.all(Object.values(models).map(Model => Model.init()));
  const email = 'bootstrap@example.org';
  const password = 'T9' + randomUUID();
  await assert.rejects(seedCatalog(email), SeedError);
  await assert.rejects(seedAdmin(email, ''), SeedError);
  assert.equal(await seedAdmin(email, password), 1);
  const admin = await User.findOne({ email }).select('+passwordHash');
  assert.equal(admin.role, 'SYSTEM_ADMIN');
  assert.equal(admin.mustChangePassword, true);
  assert.ok(await bcrypt.compare(password, admin.passwordHash));
  assert.ok(bcrypt.getRounds(admin.passwordHash) >= 10);
  assert.ok(await Organization.exists({ _id: admin.organizationId, isPlatformOrg: true }));

  // Force a late failure and verify the earlier inserts and audits rolled back.
  await assert.rejects(seedCatalog(email, { issuedTonnes: {} }), { name: 'ValidationError' });
  assert.equal(await AuditLog.countDocuments(), 2);
  assert.equal(await EmissionFactor.countDocuments(), 0);
  assert.equal(await CategoryMappingRule.countDocuments(), 0);

  assert.deepEqual(await seedCatalog(email), { factors: 7, rules: 11, projects: 3 });
  assert.equal(await EmissionFactor.countDocuments({ effectiveFrom: new Date('2026-01-01T00:00:00Z') }), 7);
  for (const { projectCode, availableTonnes } of projects) {
    const seeded = await OffsetProject.findOne({ projectCode });
    assert.equal(seeded.availableTonnes, availableTonnes);
    assert.equal(seeded.totalIssuedTonnes, availableTonnes);
  }
  assert.equal(await CategoryMappingRule.countDocuments({ ruleKind: 'EXCLUSION' }), 4);
  assert.equal(await CategoryMappingRule.countDocuments({ ruleKind: 'CATEGORY' }), 7);
  const rule = await CategoryMappingRule.findOne({ priority: 10 });
  rule.priority = 99;
  rule.ruleName = 'Renamed';
  await rule.save();
  const project = await OffsetProject.findOne();
  project.availableTonnes -= 1;
  await project.save();

  await assert.rejects(seedAdmin('other@example.org', password), SeedError);
  assert.equal(await seedAdmin(email, 'A1' + randomUUID()), 0);
  assert.deepEqual(await seedCatalog(email), { factors: 0, rules: 0, projects: 0 });
  assert.equal((await User.findById(admin._id).select('+passwordHash')).passwordHash, admin.passwordHash);
  assert.equal((await CategoryMappingRule.findById(rule._id)).priority, 99);
  assert.equal((await OffsetProject.findById(project._id)).availableTonnes, project.availableTonnes);
  assert.equal(await User.countDocuments(), 1);
  assert.equal(await Organization.countDocuments(), 1);
  assert.equal(await AuditLog.countDocuments(), 23);
  const audit = JSON.stringify(await AuditLog.find().lean());
  assert.ok(!audit.includes(password) && !audit.includes(admin.passwordHash));
});
