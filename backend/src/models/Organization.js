import { Schema, model } from 'mongoose';
import { choice, currency, optionalText, text, zero } from './fields.js';

const schema = new Schema({
  name: { ...text, index: true },
  legalEntityCode: optionalText,
  country: { ...text, uppercase: true, default: 'IN' },
  baseCurrency: currency,
  reportingFrameworkHint: choice(['BRSR_ALIGNED', 'CBAM_AWARE', 'GENERAL_GHG'], 'BRSR_ALIGNED'),
  excludeTaxByDefault: { type: Boolean, default: true },
  settingsVersion: { type: Number, default: 0, min: 0, select: false, validate: Number.isSafeInteger },
  platformPolicy: { select: false, type: new Schema({
    reviewDays: { type: Number, min: 1, max: 365, required: true },
    factorDays: { type: Number, min: 1, max: 365, required: true },
    policyVersion: { type: Number, min: 0, required: true },
  }, { _id: false }) },
  isPlatformOrg: { type: Boolean, default: false },
  statusVersion: { type: Number, default: 0, min: 0, select: false, validate: Number.isSafeInteger },
  status: { ...choice(['ACTIVE', 'SUSPENDED', 'ARCHIVED'], 'ACTIVE'), index: true },
  greenTreasuryBudget: {
    allocatedAmount: zero,
    spentAmount: zero,
    currency: { ...currency, default() { return this.baseCurrency; } },
    fiscalYear: { type: String, trim: true, minLength: 4, maxLength: 20 },
  },
}, { timestamps: true, collection: 'organizations' });

schema.pre('validate', function () {
  const budget = this.greenTreasuryBudget;
  if (budget.spentAmount > budget.allocatedAmount) {
    this.invalidate('greenTreasuryBudget.spentAmount', 'Spent amount exceeds allocation');
  }
});

export const Organization = model('Organization', schema);
