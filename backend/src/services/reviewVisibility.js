import { permissionsFor } from '../config/permissions.js';

// Project the response only. Stored evidence and preview hashes always use full snapshots.
export function reviewView(user, data) {
  if (permissionsFor(user).includes('audit.read')) return data;
  return operational(data);
}

function operational(value) {
  if (Array.isArray(value)) return value.map(operational);
  const { reviewedBy, reviewNote, actorName, actorId, actorRole, auditId,
    recalculationReason, reason, ...view } = value.toObject?.() ?? value;
  for (const key of ['transaction', 'changes', 'before', 'after']) {
    if (view[key]) view[key] = operational(view[key]);
  }
  return view;
}
