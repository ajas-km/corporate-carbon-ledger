// Application guard for model operations. Native driver access requires MongoDB privileges.
function rejectMutation() {
  throw Object.assign(new Error('Records in this collection are append-only'), {
    code: 'IMMUTABLE_RECORD', statusCode: 409,
  });
}

export function appendOnly(schema) {
  schema.pre('save', function () {
    if (!this.isNew) rejectMutation();
  });
  schema.pre(['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate',
    'findOneAndReplace', 'deleteOne', 'deleteMany', 'findOneAndDelete'], rejectMutation);
  schema.pre(['deleteOne', 'updateOne'], { document: true, query: false }, rejectMutation);
  schema.pre('bulkWrite', function (operations) {
    if (operations.some(op => Object.keys(op).length !== 1 || !op.insertOne)) rejectMutation();
  });
}
