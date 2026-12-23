import { z } from 'zod';
import { OffsetProject } from '../models/index.js';

export const projectFilters = z.strictObject({
  registry: z.enum(OffsetProject.schema.path('registry').enumValues).optional(),
  projectType: z.enum(OffsetProject.schema.path('projectType').enumValues).optional(),
  country: z.string().trim().min(2).max(80).regex(/^[^\p{Cc}]+$/u).optional(),
  maxPrice: z.string().regex(/^\d{1,14}(?:\.\d{1,2})?$/).transform(Number)
    .pipe(z.number().lt(2 ** 46)).optional(),
});

const eligible = { isActive: true, verificationStatus: 'VERIFIED', providerSource: 'SEED_CATALOG' };

class MockCatalogProvider {
  getProject(id, session) {
    return OffsetProject.findOne({ _id: id, ...eligible })
      .select('projectCode currency pricePerTonne availableTonnes').session(session).lean();
  }

  async listProjects({ registry, projectType, country, maxPrice }) {
    const filter = { ...eligible };
    if (registry) filter.registry = registry;
    if (projectType) filter.projectType = projectType;
    if (country) filter.country = country;
    if (maxPrice !== undefined) filter.pricePerTonne = { $lte: maxPrice };

    const query = OffsetProject.find(filter)
      .select('projectCode name registry projectType country region vintageYear description pricePerTonne currency availableTonnes')
      .sort({ projectCode: 1 });
    // Match a whole country name without treating user input as a regular expression.
    if (country) query.collation({ locale: 'en', strength: 2 });
    const rows = await query.lean();
    return {
      offsetProviderMode: 'LOCAL_MOCK',
      notice: 'Simulated catalog only. No live registry verification, purchases or credit ownership.',
      projects: rows.map(({ _id, ...project }) => ({ projectId: String(_id), ...project })),
    };
  }
}

export class OffsetProviderService {
  constructor(provider) {
    this.provider = provider;
  }

  getProject(id, session) {
    return this.provider.getProject(id, session);
  }

  listProjects(filters) {
    return this.provider.listProjects(filters);
  }
}

export const offsetProvider = new OffsetProviderService(new MockCatalogProvider());
