import mongoose from 'mongoose';
import { User, Organization, EmissionFactor, CategoryMappingRule, OffsetProject } from '../models/index.js';
import factors from './emissionFactors.json' with { type: 'json' };
import projects from './offsetProjects.json' with { type: 'json' };
import { rules } from './rules.js';
import { recordCreation, SeedError } from './admin.js';

// Approved opening balances for the local demo only (D7).
const openingBalances = Object.fromEntries(projects.map(p => [p.projectCode, p.availableTonnes]));

export async function seedCatalog(email, { issuedTonnes = openingBalances } = {}) {
  return mongoose.connection.transaction(async session => {
    const org = await Organization.findOne({ isPlatformOrg: true, status: 'ACTIVE' }).session(session);
    const actor = org && await User.findOne({
      organizationId: org._id, role: 'SYSTEM_ADMIN', status: 'ACTIVE', email: email?.trim().toLowerCase(),
    }).session(session);
    if (!actor) throw new SeedError('An active platform administrator is required. Run seed:admin first.');

    const added = { factors: 0, rules: 0, projects: 0 };
    async function insertMissing(Model, filter, data) {
      if (await Model.exists(filter).session(session)) return 0;
      const doc = await new Model(data).save({ session });
      await recordCreation(doc, actor, session);
      return 1;
    }

    for (const factor of factors) {
      added.factors += await insertMissing(EmissionFactor, { factorCode: factor.factorCode }, {
        ...factor, effectiveFrom: new Date('2026-01-01T00:00:00Z'), createdBy: actor._id,
      });
    }
    for (const rule of rules) {
      // Use the original seed priority as a stable identity even after a name or priority edit.
      const _id = '00000000000000000001' + String(rule.priority).padStart(4, '0');
      added.rules += await insertMissing(CategoryMappingRule, { _id }, {
        ...rule, _id, organizationId: null, createdBy: actor._id,
      });
    }
    for (const project of projects) {
      added.projects += await insertMissing(OffsetProject, { projectCode: project.projectCode }, {
        ...project, totalIssuedTonnes: issuedTonnes[project.projectCode],
      });
    }
    return added;
  });
}
