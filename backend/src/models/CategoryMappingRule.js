import { Schema, model } from 'mongoose';
import { active, categories, choice, exclusions, reference, text } from './fields.js';

const schema = new Schema({
  organizationId: reference('Organization', false),
  ruleName: { ...text, minLength: 2, maxLength: 120 },
  ruleKind: choice(['CATEGORY', 'EXCLUSION'], 'CATEGORY'),
  priority: { type: Number, min: 1, max: 10000, default: 100, required: true, validate: Number.isInteger },
  matchField: choice(['VENDOR_AND_DESC', 'VENDOR_NAME', 'DESCRIPTION', 'ACCOUNT_CODE'], 'VENDOR_AND_DESC'),
  patternType: choice(['KEYWORD_ANY', 'REGEX', 'EXACT_CODE'], 'KEYWORD_ANY'),
  keywordsOrPattern: {
    type: [{ ...text, maxLength: 120 }],
    required: true,
    validate: values => values.length >= 1 && values.length <= 50,
  },
  targetCategory: { type: String, enum: categories, required() { return this.ruleKind === 'CATEGORY'; } },
  exclusionReason: { type: String, enum: exclusions, required() { return this.ruleKind === 'EXCLUSION'; } },
  confidenceScore: { type: Number, min: 0, max: 1, default: 0.9, required: true },
  isActive: active,
  ruleVersion: { type: Number, default: 0 },
  createdBy: reference('User', false),
}, { timestamps: true, collection: 'category_mapping_rules' });
schema.pre('validate', function () {
  if (this.patternType === 'EXACT_CODE' && this.matchField !== 'ACCOUNT_CODE') {
    this.invalidate('matchField', 'Exact codes require an account code field');
  }
});
schema.index({ isActive: 1, priority: 1 });
schema.index({ organizationId: 1, isActive: 1 });

export const CategoryMappingRule = model('CategoryMappingRule', schema);
