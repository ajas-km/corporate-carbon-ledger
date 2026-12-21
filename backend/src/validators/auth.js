import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { currencies } from '../models/fields.js';
import { ApiError } from '../middleware/http.js';

const email = z.string().trim().max(254).email().toLowerCase();
const password = z.string().min(8).max(128).refine(value => !bcrypt.truncates(value),
  'Password exceeds the 72-byte bcrypt limit.');
const newPassword = password.refine(value => /[A-Z]/.test(value) && /\d/.test(value),
  'Include an uppercase letter and a digit.');

export const registerSchema = z.strictObject({
  fullName: z.string().trim().min(2).max(120),
  organizationName: z.string().trim().min(2).max(160),
  email, password: newPassword,
  baseCurrency: z.enum(currencies).default('INR'),
  country: z.string().trim().min(2).max(4).toUpperCase().default('IN'),
});
export const loginSchema = z.strictObject({ email, password });
export const changeSchema = z.strictObject({ currentPassword: password, newPassword })
  .refine(data => data.currentPassword !== data.newPassword, {
    path: ['newPassword'], message: 'Choose a different password.',
  });

export function validate(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    const details = result.error.issues.map(issue => ({
      path: issue.path.join('.'), message: issue.code === 'unrecognized_keys' ? 'Unexpected field.' : issue.message,
    }));
    throw new ApiError(400, 'VALIDATION_ERROR', 'Check the submitted fields.', details);
  }
  return result.data;
}
