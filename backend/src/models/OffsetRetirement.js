import { Schema, model } from 'mongoose';
import { amount, choice, currencies, optionalText, period, reference, text, uniqueCode } from './fields.js';
import { appendOnly } from './plugins/appendOnly.js';

const schema = new Schema({
  organizationId: reference('Organization'),
  projectId: reference('OffsetProject'),
  executedBy: reference('User'),
  // Optional on historical fixtures created before D46 and D47.
  requestId: String,
  requestDigest: String,
  fiscalYear: String,
  offsetProviderMode: { type: String, enum: ['LOCAL_MOCK'] },
  projectSnapshot: {
    projectCode: String, name: String, registry: String, projectType: String,
    country: String, region: String, vintageYear: Number,
  },
  retirementCode: uniqueCode,
  certificateSerial: uniqueCode,
  reportingPeriod: period,
  tonnesRetired: { ...amount, min: 0.01 },
  pricePerTonneSnapshot: amount,
  totalCost: amount,
  currency: choice(currencies),
  status: choice(['PENDING', 'PURCHASED', 'RETIRED', 'FAILED'], 'RETIRED'),
  beneficiaryName: { ...text, maxLength: 160 },
  retirementReason: { ...optionalText, maxLength: 300 },
  retiredAt: { type: Date, required: true },
}, { timestamps: true, collection: 'offset_retirements' });
schema.index({ projectId: 1, status: 1 });
schema.index({ organizationId: 1, reportingPeriod: 1 });
schema.index({ organizationId: 1, retiredAt: -1 });
schema.index({ organizationId: 1, executedBy: 1, requestId: 1 }, {
  unique: true, partialFilterExpression: { requestId: { $type: 'string' } },
});
schema.plugin(appendOnly);

export const OffsetRetirement = model('OffsetRetirement', schema);
