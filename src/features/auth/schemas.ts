import { z } from 'zod';

export const PASSWORD_RULES = { min: 10, max: 72 } as const;

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/;

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter your email address.')
  .max(254, 'That email address is too long.')
  .pipe(z.email('Enter a valid email address.'));

export const PasswordSchema = z
  .string()
  .min(PASSWORD_RULES.min, `Use at least ${PASSWORD_RULES.min} characters.`)
  .max(PASSWORD_RULES.max, `Use at most ${PASSWORD_RULES.max} characters.`)
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Include at least one letter and one number.');

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name.')
  .max(50, 'Use 50 characters or fewer.')
  .refine((v) => !CONTROL_CHARS.test(v), 'Remove unsupported characters.');

export const SignUpSchema = z
  .object({ displayName: DisplayNameSchema, email: EmailSchema, password: PasswordSchema })
  .refine((v) => v.password.toLowerCase() !== v.email, { message: "Your password can't be your email address.", path: ['password'] });
export type SignUpInput = z.input<typeof SignUpSchema>;

export const SignInSchema = z.object({ email: EmailSchema, password: z.string().min(1, 'Enter your password.').max(PASSWORD_RULES.max) });
export type SignInInput = z.input<typeof SignInSchema>;

export const ResetRequestSchema = z.object({ email: EmailSchema });
export type ResetRequestInput = z.input<typeof ResetRequestSchema>;

export const NewPasswordSchema = z
  .object({ password: PasswordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match.", path: ['confirm'] });
export type NewPasswordInput = z.input<typeof NewPasswordSchema>;

export const ChangePasswordSchema = z
  .object({ current: z.string().min(1, 'Enter your current password.').max(PASSWORD_RULES.max), password: PasswordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords don't match.", path: ['confirm'] })
  .refine((v) => v.password !== v.current, { message: 'Choose a password you haven’t used here.', path: ['password'] });
export type ChangePasswordInput = z.input<typeof ChangePasswordSchema>;

/** Password strength hint shown while typing (guidance only; the server enforces the rules). */
export function passwordStrength(password: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (password.length === 0) return { score: 0, label: '' };
  let score = 0;
  if (password.length >= PASSWORD_RULES.min) score++;
  if (/[A-Za-z]/.test(password) && /\d/.test(password)) score++;
  if (password.length >= 14 || (/[^A-Za-z0-9]/.test(password) && /[A-Z]/.test(password) && /[a-z]/.test(password))) score++;
  const clamped = Math.min(score, 3) as 0 | 1 | 2 | 3;
  return { score: clamped, label: ['Too short', 'Weak', 'Good', 'Strong'][clamped]! };
}
