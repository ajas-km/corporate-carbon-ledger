import { Schema, model } from 'mongoose';
import { choice, reference, roles, text } from './fields.js';

const schema = new Schema({
  organizationId: { ...reference('Organization'), index: true },
  fullName: { ...text, minLength: 2, maxLength: 120 },
  email: { ...text, lowercase: true, unique: true, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  passwordHash: { type: String, required: true, select: false },
  sessionVersion: { type: Number, default: 0, required: true, min: 0, validate: Number.isSafeInteger },
  mustChangePassword: { type: Boolean, required: true, default: true },
  role: choice(roles, 'SUSTAINABILITY_ANALYST'),
  status: choice(['ACTIVE', 'INVITED', 'SUSPENDED'], 'ACTIVE'),
  lastLoginAt: { type: Date, default: null },
}, {
  timestamps: true,
  collection: 'users',
  toJSON: { transform(_doc, result) { delete result.passwordHash; } },
});
schema.index({ organizationId: 1, role: 1 });
schema.index({ organizationId: 1, status: 1 });

export const User = model('User', schema);
