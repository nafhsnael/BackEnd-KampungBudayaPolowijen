import { z } from 'zod';

const imageUrl = z.string().url().max(2048).nullable().optional();
const whatsappNumber = z
  .string()
  .trim()
  .max(30)
  .regex(/^(?:\+?[0-9][0-9\s()-]*)?$/, 'Nomor WhatsApp hanya boleh berisi angka dan format telepon.')
  .transform((value) => value || null)
  .nullable()
  .optional();

export const UmkmListQuerySchema = z.object({
  category: z.string().trim().max(100).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional(),
  per_page: z.coerce.number().int().min(1).max(100).optional(),
});

export const CreateUmkmSchema = z.object({
  name: z.string().trim().min(1).max(150),
  category: z.string().trim().min(1).max(100),
  description: z.string().trim().max(5000).optional(),
  price: z.coerce.number().finite().min(0).optional().default(0),
  imageUrl,
  whatsappNumber,
});

export const UpdateUmkmSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  price: z.coerce.number().finite().min(0).optional(),
  imageUrl,
  whatsappNumber,
});
