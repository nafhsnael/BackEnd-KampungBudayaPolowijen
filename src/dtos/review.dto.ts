import { z } from 'zod';

const ReviewCategorySchema = z.preprocess(
  (value: unknown) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  z.enum(['umkm', 'event', 'paket_kunjungan']).default('paket_kunjungan'),
);

export const ReviewSchema = z.object({
  category: ReviewCategorySchema,
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(2000),
});

export const ReviewListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(50).default(10),
});

export type ReviewDTO = z.infer<typeof ReviewSchema>;
