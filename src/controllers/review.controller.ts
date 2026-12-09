import { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import pool from '../config/database';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../errors/app.error';
import { ReviewListQuerySchema, ReviewSchema } from '../dtos/review.dto';
import { parseValidatedInput } from '../utils/validation.util';
import { ApiResponse } from '../utils/response.util';

interface ReviewRow extends RowDataPacket {
  id: string;
  userId: string;
  rating: number | string;
  category: 'umkm' | 'event' | 'paket_kunjungan' | null;
  comment: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  name: string;
  avatarUrl: string | null;
}

const REVIEW_SELECT = `
  SELECT r.id, r.user_id AS "userId", r.rating, r.category, r.comment,
         r.created_at AS "createdAt", r.updated_at AS "updatedAt",
         COALESCE(NULLIF(u.full_name, ''), 'Pengunjung') AS name,
         u.avatar_url AS "avatarUrl"
  FROM reviews r
  LEFT JOIN users u ON u.id::text = r.user_id
`;

function publicReview(row: ReviewRow) {
  return {
    id: row.id,
    name: row.name,
    avatarUrl: row.avatarUrl,
    category: row.category,
    rating: Number(row.rating),
    comment: row.comment,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function hasUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

function requireUserId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError('Authentication is required');
  return req.auth.userId;
}

function requireReviewId(id: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new BadRequestError('ID ulasan tidak valid.');
  }
}

export class ReviewController {
  constructor(private readonly database: typeof pool = pool) {}

  summary = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [[summaryRows], [dailyCounts]] = await Promise.all([
        this.database.query<RowDataPacket[]>(
          `SELECT COALESCE(AVG(rating), 0)::double precision AS "averageRating",
                COUNT(*)::int AS "reviewCount"
         FROM reviews`
        ),
        this.database.query<RowDataPacket[]>(
          `WITH days AS (
             SELECT generate_series(
               date_trunc('day', NOW()) - INTERVAL '6 days',
               date_trunc('day', NOW()),
               INTERVAL '1 day'
             ) AS day_start
           )
           SELECT to_char(days.day_start, 'YYYY-MM-DD') AS date,
                  COUNT(r.id)::int AS count
           FROM days
           LEFT JOIN reviews r
             ON r.created_at >= days.day_start
            AND r.created_at < days.day_start + INTERVAL '1 day'
           GROUP BY days.day_start
           ORDER BY days.day_start`
        ),
      ]);
      const summary = summaryRows[0] ?? { averageRating: 0, reviewCount: 0 };
      ApiResponse.success({
        res,
        message: 'Ringkasan ulasan berhasil diambil',
        data: {
          averageRating: Number(summary.averageRating),
          reviewCount: Number(summary.reviewCount),
          dailyCounts: dailyCounts.map((row) => ({
            date: row.date,
            count: Number(row.count),
          })),
        },
      });
    } catch (error) {
      next(error);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { page, per_page: perPage } = parseValidatedInput(
        ReviewListQuerySchema,
        req.query
      );
      const offset = (page - 1) * perPage;
      const [[countRows], [rows]] = await Promise.all([
        this.database.query<RowDataPacket[]>('SELECT COUNT(*)::int AS total FROM reviews'),
        this.database.query<ReviewRow[]>(
          `${REVIEW_SELECT}
           ORDER BY r.created_at DESC, r.id DESC
           LIMIT ? OFFSET ?`,
          [perPage, offset]
        ),
      ]);
      const total = Number(countRows[0]?.total ?? 0);
      const totalPages = Math.ceil(total / perPage);

      ApiResponse.success({
        res,
        message: 'Daftar ulasan berhasil diambil',
        data: rows.map(publicReview),
        meta: {
          page,
          perPage,
          total,
          totalPages,
          hasMore: page < totalPages,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  getMine = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = requireUserId(req);
      const [rows] = await this.database.query<ReviewRow[]>(
        `${REVIEW_SELECT}
         WHERE r.user_id = ?
         LIMIT 1`,
        [userId]
      );
      ApiResponse.success({
        res,
        message: 'Ulasan Anda berhasil diambil',
        data: { review: rows[0] ? publicReview(rows[0]) : null },
      });
    } catch (error) {
      next(error);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = requireUserId(req);
      const data = parseValidatedInput(ReviewSchema, req.body);
      const id = randomUUID();
      try {
        await this.database.query<ResultSetHeader>(
          `INSERT INTO reviews (id, user_id, category, rating, comment)
           VALUES (?, ?, ?, ?, ?)`,
          [id, userId, data.category, data.rating, data.comment]
        );
      } catch (error) {
        if (hasUniqueViolation(error)) {
          throw new ConflictError('Anda sudah pernah memberikan ulasan.');
        }
        throw error;
      }

      const review = await this.findById(id);
      if (!review) throw new NotFoundError('Ulasan yang baru dibuat tidak ditemukan.');
      ApiResponse.success({
        res,
        statusCode: 201,
        message: 'Ulasan berhasil dikirim',
        data: publicReview(review),
      });
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = requireUserId(req);
      requireReviewId(req.params.id);
      const data = parseValidatedInput(ReviewSchema, req.body);
      const existing = await this.findById(req.params.id);
      if (!existing) throw new NotFoundError('Ulasan tidak ditemukan.');
      if (existing.userId !== userId) {
        throw new ForbiddenError('Anda hanya dapat mengubah ulasan milik sendiri.');
      }

      await this.database.query<ResultSetHeader>(
        `UPDATE reviews
         SET category = ?, rating = ?, comment = ?, updated_at = NOW()
         WHERE id = ? AND user_id = ?`,
        [data.category, data.rating, data.comment, req.params.id, userId]
      );
      const updated = await this.findById(req.params.id);
      if (!updated) throw new NotFoundError('Ulasan tidak ditemukan.');
      ApiResponse.success({
        res,
        message: 'Ulasan berhasil diperbarui',
        data: publicReview(updated),
      });
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = requireUserId(req);
      requireReviewId(req.params.id);
      const existing = await this.findById(req.params.id);
      if (!existing) throw new NotFoundError('Ulasan tidak ditemukan.');
      if (existing.userId !== userId) {
        throw new ForbiddenError('Anda hanya dapat menghapus ulasan milik sendiri.');
      }

      await this.database.query<ResultSetHeader>(
        'DELETE FROM reviews WHERE id = ? AND user_id = ?',
        [req.params.id, userId]
      );
      ApiResponse.success({
        res,
        message: 'Ulasan berhasil dihapus',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  };

  moderateDelete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      requireReviewId(req.params.id);
      const [result] = await this.database.query<ResultSetHeader>(
        'DELETE FROM reviews WHERE id = ?',
        [req.params.id]
      );
      if (result.affectedRows === 0) {
        throw new NotFoundError('Ulasan tidak ditemukan.');
      }
      ApiResponse.success({
        res,
        message: 'Ulasan berhasil dihapus oleh admin',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  };

  private async findById(id: string): Promise<ReviewRow | null> {
    const [rows] = await this.database.query<ReviewRow[]>(
      `${REVIEW_SELECT}
       WHERE r.id = ?
       LIMIT 1`,
      [id]
    );
    return rows[0] ?? null;
  }
}

export const reviewController = new ReviewController();
