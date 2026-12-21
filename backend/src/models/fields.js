import { Schema } from 'mongoose';

export const roles = ['SYSTEM_ADMIN', 'ORG_ADMIN', 'TREASURY_MANAGER', 'SUSTAINABILITY_ANALYST', 'AUDITOR_VIEWER'];
export const categories = [
  'FREIGHT_LOGISTICS', 'RAW_MATERIALS_METALS', 'PACKAGING', 'CLOUD_IT_SERVICES',
  'OFFICE_FACILITIES', 'BUSINESS_TRAVEL', 'PROFESSIONAL_SERVICES',
];
export const exclusions = ['TAX_OR_DUTY', 'NON_EMISSION_TRANSFER'];
export const currencies = ['INR', 'USD', 'EUR'];

export const text = { type: String, trim: true, required: true };
export const optionalText = { type: String, trim: true, default: '' };
export const reference = (ref, required = true) => ({
  type: Schema.Types.ObjectId, ref, required, ...(required ? {} : { default: null }),
});
export const choice = (values, initial) => ({
  type: String, enum: values, required: true, default: initial,
});
export const currency = choice(currencies, 'INR');
export const period = { ...text, match: /^\d{4}-(Q[1-4]|0[1-9]|1[0-2])$/ };
export const amount = { type: Number, required: true, min: 0, validate: Number.isFinite };
export const zero = { ...amount, default: 0 };
export const active = { type: Boolean, default: true, required: true };
export const uniqueCode = { ...text, unique: true };
