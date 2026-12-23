import { Schema, model } from 'mongoose';
import { reference, text } from './fields.js';
import { appendOnly } from './plugins/appendOnly.js';

const schema = new Schema({
  organizationId: reference('Organization'), transactionId: reference('LedgerTransaction'),
  batchId: reference('LedgerBatch'), actorId: reference('User'), actorName: text,
  recalculationReason: String, auditId: reference('AuditLog'), action: text, invoice: text, vendor: text,
  before: { type: Schema.Types.Mixed, required: true },
  after: { type: Schema.Types.Mixed, required: true },
}, { collection: 'transaction_history', timestamps: { createdAt: true, updatedAt: false } });
schema.index({ organizationId: 1, createdAt: -1, _id: -1 });
schema.index({ organizationId: 1, transactionId: 1 });
schema.plugin(appendOnly);
export const TransactionHistory = model('TransactionHistory', schema);
