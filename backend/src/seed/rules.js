// Consolidated PRD Appendix B. Exclusions run before category matching.
function exclusion(priority, ruleName, exclusionReason, keywordsOrPattern) {
  return { priority, ruleName, ruleKind: 'EXCLUSION', exclusionReason, keywordsOrPattern };
}

function category(priority, ruleName, targetCategory, confidenceScore, keywordsOrPattern) {
  return { priority, ruleName, ruleKind: 'CATEGORY', targetCategory, confidenceScore, keywordsOrPattern };
}

export const rules = [
  {
    ...exclusion(1, 'GL Code — GST/VAT Liability', 'TAX_OR_DUTY', ['2190']),
    matchField: 'ACCOUNT_CODE',
    patternType: 'EXACT_CODE',
  },
  exclusion(2, 'Tax & Duty Remittances', 'TAX_OR_DUTY', [
    'gst remittance', 'gst payment', 'vat remittance', 'vat payment', 'tds payment', 'tax remittance', 'customs duty',
  ]),
  exclusion(3, 'Intercompany & Financing Movements', 'NON_EMISSION_TRANSFER', [
    'intercompany', 'inter company', 'loan repayment', 'loan principal', 'security deposit', 'dividend',
  ]),
  exclusion(4, 'Payroll', 'NON_EMISSION_TRANSFER', ['payroll', 'salary', 'salaries']),
  category(10, 'Freight & Cargo Carriers', 'FREIGHT_LOGISTICS', 0.92, [
    'freight', 'cargo', 'logistics', 'shipping', 'courier', 'trucking', 'dispatch',
  ]),
  category(20, 'Steel, Aluminum & Metals', 'RAW_MATERIALS_METALS', 0.90, [
    'steel', 'alloy', 'aluminum', 'aluminium', 'metal', 'copper', 'iron', 'ingot',
  ]),
  category(30, 'Packaging & Corrugated', 'PACKAGING', 0.88, [
    'packaging', 'carton', 'box', 'mailer', 'pallet', 'wrap', 'corrugated',
  ]),
  category(40, 'Cloud, Hosting & SaaS', 'CLOUD_IT_SERVICES', 0.86, [
    'cloud', 'aws', 'azure', 'gcp', 'hosting', 'server', 'database', 'saas', 'software',
  ]),
  category(50, 'Flights, Rail & Travel', 'BUSINESS_TRAVEL', 0.85, [
    'flight', 'airline', 'airfare', 'hotel', 'travel', 'rail', 'cab', 'itinerary',
  ]),
  category(60, 'Office Lease & Utilities', 'OFFICE_FACILITIES', 0.82, [
    'office rent', 'facility', 'janitorial', 'housekeeping', 'water', 'maintenance',
  ]),
  category(70, 'Consulting & Professional Services', 'PROFESSIONAL_SERVICES', 0.80, [
    'consulting', 'advisory', 'legal', 'audit', 'accounting', 'professional services',
  ]),
];
