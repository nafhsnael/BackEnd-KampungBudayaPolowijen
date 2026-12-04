import { z } from 'zod';

/**
 * DTO & Validation Schema for Standard Email & Password Login
 */
export const LoginSchema = z.object({
  email: z
    .string({ error: 'Email is required' })
    .email('Invalid email address format')
    .toLowerCase()
    .trim(),
  password: z
    .string({ error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters long'),
});

export type LoginDTO = z.infer<typeof LoginSchema>;

export const RegisterSchema = z.object({
  name: z
    .string({ error: 'Name is required' })
    .trim()
    .min(1, 'Name is required')
    .max(150, 'Name must not exceed 150 characters'),
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .email('Invalid email address format')
    .toLowerCase(),
  password: z
    .string({ error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters long'),
});

export type RegisterDTO = z.infer<typeof RegisterSchema>;

/**
 * DTO & Validation Schema for Google OAuth Login
 */
export const GoogleLoginSchema = z.object({
  idToken: z
    .string({ error: 'Google ID Token is required' })
    .min(1, 'Google ID Token cannot be empty'),
});

export type GoogleLoginDTO = z.infer<typeof GoogleLoginSchema>;
