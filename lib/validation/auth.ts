import { z } from 'zod';

/** Los mensajes son claves de `t.auth.errors`, para poder traducirlos. */
export const loginSchema = z.object({
  email: z.email('email'),
  password: z.string().min(1, 'passwordRequired'),
});

export const registerSchema = z.object({
  role: z.enum(['customer', 'professional']),
  fullName: z.string().trim().min(2, 'name'),
  email: z.email('email'),
  password: z.string().min(8, 'password'),
  terms: z.boolean().refine((v) => v, 'terms'),
});

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;

export const emailSchema = z.object({ email: z.email('email') });
export const newPasswordSchema = z.object({ password: z.string().min(8, 'password') });
