import { Schema, model } from 'mongoose';
import { amount, choice, currencies, optionalText, period, reference, text, uniqueCode } from './fields.js';
import { appendOnly } from './plugins/appendOnly.js';

const schema = new Schema({
  organizationId: reference('Organization'),
  projectId: reference('OffsetProject'),
  executedBy: reference('User'),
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
schema.index({ organizationId: 1, reportingPeriod: 1 });
schema.index({ organizationId: 1, retiredAt: -1 });
schema.plugin(appendOnly);

export const OffsetRetirement = model('OffsetRetirement', schema);
