import { listLocalProjects, saveLocalProject } from './projectAdmin.js';
import { ApiError } from '../middleware/http.js';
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
  listAdminProjects(query) {
    return listLocalProjects(query);
  }

  saveProject(actor, version, input, id) {
    return saveLocalProject(actor, version, input, id);
  }

  async getProject(id, session, executing) {
    const project = await OffsetProject.findOne({ _id: id, providerSource: eligible.providerSource })
      .select('projectCode name registry projectType country region vintageYear currency pricePerTonne availableTonnes isActive verificationStatus')
      .session(session).lean();
    if (project && (!project.isActive || project.verificationStatus !== eligible.verificationStatus)) {
      if (executing) throw new ApiError(422, 'PROJECT_UNAVAILABLE', 'This simulated project is no longer eligible.');
      return null;
    }
    return project;
  }

  async retire(project, quote, session) {
    const result = await OffsetProject.updateOne({
      ...eligible, _id: project._id, pricePerTonne: quote.pricePerTonne, currency: quote.currency,
      availableTonnes: { $eq: quote.availableTonnes, $gte: quote.tonnesToRetire },
    }, { $set: { availableTonnes: quote.availableTonnesAfter }, $inc: { projectVersion: 1 } }, { session, runValidators: true });
    if (result.modifiedCount !== 1) throw new ApiError(409, 'STALE_QUOTE', 'Refresh the project quote.');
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

  listAdminProjects(query) {
    return this.provider.listAdminProjects(query);
  }

  saveProject(actor, version, input, id) {
    return this.provider.saveProject(actor, version, input, id);
  }

  getProject(id, session, executing = false) {
    return this.provider.getProject(id, session, executing);
  }

  retire(project, quote, session) {
    return this.provider.retire(project, quote, session);
  }

  listProjects(filters) {
    return this.provider.listProjects(filters);
  }
}

export const offsetProvider = new OffsetProviderService(new MockCatalogProvider());
