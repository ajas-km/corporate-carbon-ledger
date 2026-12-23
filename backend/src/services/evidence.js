export function evidence(row) {
  const { mappedCategory, mappingSource, mappingConfidence, classification, calculationStatus,
    reviewReason, exclusionReason, decisionReason, reviewNote, reviewedAt, reviewedBy,
    emissionFactorSnapshot, estimatedEmissionsKgCo2e, estimatedEmissionsTonnesCo2e, cleanedAmount, currency } = row;
  return { mappedCategory, mappingSource, mappingConfidence, classification, calculationStatus,
    reviewReason, exclusionReason, decisionReason, reviewNote, reviewedAt, reviewedBy,
    emissionFactorSnapshot, estimatedEmissionsKgCo2e, estimatedEmissionsTonnesCo2e, cleanedAmount, currency };
}
