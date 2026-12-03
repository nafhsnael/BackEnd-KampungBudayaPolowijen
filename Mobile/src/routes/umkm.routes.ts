import { Router } from 'express';
import { QueryResultRow } from 'pg';
import { pool } from '../config/database';
import { umkmQuerySchema } from '../dtos';
import { HttpError } from '../errors';
import { optionalAuth, requireAuth } from '../middleware/auth';

interface UmkmRow extends QueryResultRow {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: string | number;
  cover_url: string | null;
  image_urls: string[] | null;
  craftsman_name: string | null;
  whatsapp_number: string | null;
  is_wishlisted: boolean | number;
}

interface CountRow extends QueryResultRow {
  total: string;
}

interface GalleryImageRow extends QueryResultRow {
  umkm_id: string;
  image_url: string;
}

const router = Router();
export const wishlistRouter = Router();

router.get('/categories', async (_req, res, next) => {
  try {
    const { rows } = await pool.query<{ name: string }>(
      'SELECT DISTINCT category AS name FROM umkm WHERE category <> $1 ORDER BY category',
      [''],
    );
    res.json({ data: rows });
  } catch (error) {
    next(error);
  }
});

router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const { category, q, page, per_page: perPage } = umkmQuerySchema.parse(req.query);
    const countFilter = buildUmkmFilter(category, q);
    const dataFilter = buildUmkmFilter(category, q, 2);
    const { rows: countRows } = await pool.query<CountRow>(
      `SELECT COUNT(*) AS total FROM umkm u ${countFilter.where}`,
      countFilter.params,
    );
    const total = Number(countRows[0].total);
    const offset = (page - 1) * perPage;
    const userId = req.mobileUser?.userId ?? null;
    const { rows } = await pool.query<UmkmRow>(
      `SELECT u.id, u.name, u.category, u.description, TRUNC(u.price) AS price,
              u.image_url AS cover_url, u.image_urls, u.craftsman_name, u.whatsapp_number,
              CASE WHEN $1::uuid IS NULL THEN FALSE ELSE EXISTS(
                SELECT 1 FROM wishlists w WHERE w.user_id = $1::uuid AND w.umkm_id = u.id
              ) END AS is_wishlisted
       FROM umkm u ${dataFilter.where}
       ORDER BY u.created_at DESC, u.name ASC
       LIMIT $${dataFilter.params.length + 2} OFFSET $${dataFilter.params.length + 3}`,
      [userId, ...dataFilter.params, perPage, offset],
    );
    res.json({
      data: await addGalleryImages(rows),
      meta: { page, per_page: perPage, total },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query<UmkmRow>(
      `SELECT u.id, u.name, u.category, u.description, TRUNC(u.price) AS price,
              u.image_url AS cover_url, u.image_urls, u.craftsman_name, u.whatsapp_number,
              CASE WHEN $1::uuid IS NULL THEN FALSE ELSE EXISTS(
                SELECT 1 FROM wishlists w WHERE w.user_id = $1::uuid AND w.umkm_id = u.id
              ) END AS is_wishlisted
       FROM umkm u WHERE u.id::text = $2 LIMIT 1`,
      [req.mobileUser?.userId ?? null, req.params.id],
    );
    const product = rows[0];
    if (!product) throw new HttpError(404, 'Data UMKM tidak ditemukan');
    res.json({ data: (await addGalleryImages([product]))[0] });
  } catch (error) {
    next(error);
  }
});

wishlistRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { page, per_page: perPage } = umkmQuerySchema.parse(req.query);
    const userId = req.mobileUser!.userId;
    const { rows: countRows } = await pool.query<CountRow>(
      'SELECT COUNT(*) AS total FROM wishlists WHERE user_id = $1::uuid',
      [userId],
    );
    const total = Number(countRows[0].total);
    const { rows } = await pool.query<UmkmRow>(
      `SELECT u.id, u.name, u.category, u.description, TRUNC(u.price) AS price,
              u.image_url AS cover_url, u.image_urls, u.craftsman_name, u.whatsapp_number,
              TRUE AS is_wishlisted
       FROM wishlists w JOIN umkm u ON u.id = w.umkm_id
       WHERE w.user_id = $1::uuid
       ORDER BY w.created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, perPage, (page - 1) * perPage],
    );
    res.json({
      data: await addGalleryImages(rows),
      meta: { page, per_page: perPage, total },
    });
  } catch (error) {
    next(error);
  }
});

router.put('/:id/wishlist', requireAuth, async (req, res, next) => {
  try {
    await ensureProductExists(req.params.id);
    await pool.query(
      `INSERT INTO wishlists (user_id, umkm_id) VALUES ($1::uuid, $2::uuid)
       ON CONFLICT (user_id, umkm_id) DO NOTHING`,
      [req.mobileUser!.userId, req.params.id],
    );
    res.json({ data: null });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id/wishlist', requireAuth, async (req, res, next) => {
  try {
    await ensureProductExists(req.params.id);
    await pool.query(
      'DELETE FROM wishlists WHERE user_id = $1::uuid AND umkm_id = $2::uuid',
      [req.mobileUser!.userId, req.params.id],
    );
    res.json({ data: null });
  } catch (error) {
    next(error);
  }
});

async function ensureProductExists(id: string): Promise<void> {
  const { rows } = await pool.query<{ exists: number }>(
    'SELECT 1 AS exists FROM umkm WHERE id::text = $1 LIMIT 1',
    [id],
  );
  if (rows.length === 0) throw new HttpError(404, 'Data UMKM tidak ditemukan');
}

async function addGalleryImages(products: UmkmRow[]) {
  if (products.length === 0) return [];
  const ids = products.map((product) => product.id);
  const { rows: imageRows } = await pool.query<GalleryImageRow>(
    `SELECT umkm_id, image_url FROM umkm_images
     WHERE umkm_id = ANY($1::uuid[]) ORDER BY sort_order, id`,
    [ids],
  );
  const gallery = new Map<string, string[]>();
  for (const image of imageRows) {
    const current = gallery.get(image.umkm_id) ?? [];
    current.push(image.image_url);
    gallery.set(image.umkm_id, current);
  }
  return products.map((product) => {
    const { image_urls: imageUrls, ...responseProduct } = product;
    const legacyImages = [...new Set([
      ...(imageUrls ?? []),
      ...(product.cover_url ? [product.cover_url] : []),
    ])];
    return {
      ...responseProduct,
      price: Number(product.price),
      is_wishlisted: Boolean(product.is_wishlisted),
      images: gallery.get(product.id) ?? legacyImages,
    };
  });
}

function buildUmkmFilter(category?: string, q?: string, firstParameter = 1): {
  where: string;
  params: string[];
} {
  const clauses: string[] = [];
  const params: string[] = [];
  if (category) {
    params.push(category);
    clauses.push(`u.category = $${firstParameter + params.length - 1}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const placeholder = `$${firstParameter + params.length - 1}`;
    clauses.push(`(u.name ILIKE ${placeholder} OR u.description ILIKE ${placeholder}
      OR u.craftsman_name ILIKE ${placeholder})`);
  }
  return {
    where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

export default router;
