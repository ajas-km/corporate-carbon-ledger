import { Schema, model } from 'mongoose';
import { choice, optionalText, reference, roles, text } from './fields.js';
import { appendOnly } from './plugins/appendOnly.js';

const schema = new Schema({
  organizationId: reference('Organization', false),
  actorId: reference('User'),
  actorRole: choice(roles),
  actionType: text,
  targetCollection: text,
  targetId: text,
  reason: { type: String, trim: true, maxlength: 500 },
  beforeSnapshot: { type: Schema.Types.Mixed, default: null },
  afterSnapshot: { type: Schema.Types.Mixed, default: null },
  ipAddress: optionalText,
  userAgent: optionalText,
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'audit_logs' });
schema.index({ organizationId: 1, createdAt: -1 });
schema.index({ actionType: 1, createdAt: -1 });
schema.index({ targetCollection: 1, targetId: 1 });
schema.plugin(appendOnly);

export const AuditLog = model('AuditLog', schema);
