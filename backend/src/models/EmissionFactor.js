import { Schema, model } from 'mongoose';
import { active, amount, categories, choice, reference, text, uniqueCode } from './fields.js';

const schema = new Schema({
  factorCode: { ...uniqueCode, uppercase: true, minLength: 3, maxLength: 60 },
  category: choice(categories),
  methodologyType: choice(['SPEND_BASED', 'ACTIVITY_BASED'], 'SPEND_BASED'),
  region: { ...text, uppercase: true, minLength: 2, maxLength: 16 },
  currencyOrUnit: { ...text, maxLength: 24 },
  factorValueKgCo2e: amount,
  version: { ...text, maxLength: 24 },
  sourceName: { ...text, minLength: 2, maxLength: 160 },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: { type: Date, default: null },
  isActive: active,
  lifecycleVersion: { type: Number, default: 0 },
  createdBy: reference('User', false),
}, { timestamps: true, collection: 'emission_factors' });

// Only lifecycle fields may change. Publish a new factor for a revised calculation basis.
const editable = new Set(['isActive', 'effectiveTo', 'lifecycleVersion', 'updatedAt']);
function rejectChange() {
  throw Object.assign(new Error('Publish a new factor version instead'), {
    code: 'FACTOR_VERSION_REQUIRED', statusCode: 409,
  });
}
schema.pre('save', function () {
  if (!this.isNew && this.modifiedPaths().some(path => !editable.has(path))) rejectChange();
});
// Load and save lifecycle edits so date validation sees the original effectiveFrom.
schema.pre(['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace',
  'deleteOne', 'deleteMany', 'findOneAndDelete'], rejectChange);
schema.pre('deleteOne', { document: true, query: false }, rejectChange);
schema.pre('bulkWrite', function (operations) {
  if (operations.some(op => Object.keys(op).length !== 1 || !op.insertOne)) rejectChange();
});
schema.pre('validate', function () {
  if (this.effectiveTo && this.effectiveTo < this.effectiveFrom) {
    this.invalidate('effectiveTo', 'End date precedes start date');
  }
});
schema.index({ category: 1, region: 1, isActive: 1 });
schema.index({ category: 1, region: 1, currencyOrUnit: 1, isActive: 1 });

export const EmissionFactor = model('EmissionFactor', schema);
