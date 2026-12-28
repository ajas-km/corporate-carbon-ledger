import { Schema, model } from 'mongoose';
import { active, amount, choice, currency, optionalText, text, uniqueCode } from './fields.js';

const schema = new Schema({
  projectCode: { ...uniqueCode, uppercase: true, minLength: 3, maxLength: 40 },
  name: { ...text, minLength: 2, maxLength: 160 },
  registry: choice(['VERRA_VCS', 'GOLD_STANDARD', 'ACR', 'CAR', 'PURO_EARTH', 'SIMULATED_VERIFIED']),
  projectType: choice(['REFORESTATION_NATURE', 'CLEAN_ENERGY', 'METHANE_CAPTURE',
    'CLEAN_COOKSTOVES', 'TECH_REMOVAL']),
  country: { ...text, minLength: 2, maxLength: 80 },
  region: { ...optionalText, maxLength: 80 },
  vintageYear: { type: Number, min: 2015, max: 2035, required: true, validate: Number.isInteger },
  pricePerTonne: { ...amount, min: 0.01 },
  currency,
  totalIssuedTonnes: amount,
  availableTonnes: amount,
  verificationStatus: choice(['VERIFIED', 'PENDING_REVIEW', 'SUSPENDED'], 'VERIFIED'),
  providerSource: choice(['SEED_CATALOG', 'PATCH_API', 'CLOVERLY_API'], 'SEED_CATALOG'),
  description: { ...optionalText, maxLength: 1000 },
  isActive: active,
  projectVersion: { type: Number, default: 0 },
}, { timestamps: true, collection: 'offset_projects' });

schema.pre('validate', function () {
  if (this.availableTonnes > this.totalIssuedTonnes) {
    this.invalidate('availableTonnes', 'Available tonnes exceed issued tonnes');
  }
});
schema.index({ isActive: 1, verificationStatus: 1 });
schema.index({ registry: 1, projectType: 1 });

export const OffsetProject = model('OffsetProject', schema);
