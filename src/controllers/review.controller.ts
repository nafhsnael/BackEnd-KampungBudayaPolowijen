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
  comment: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  name: string;
  avatarUrl: string | null;
}

const REVIEW_SELECT = `
  SELECT r.id, r.user_id AS "userId", r.rating, r.comment,
         r.created_at AS "createdAt", r.updated_at AS "updatedAt",
         u.full_name AS name, u.avatar_url AS "avatarUrl"
  FROM reviews r
  JOIN users u ON u.id::text = r.user_id
`;

function publicReview(row: ReviewRow) {
  return {
    id: row.id,
    name: row.name,
    avatarUrl: row.avatarUrl,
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
  summary = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT COALESCE(AVG(rating), 0)::float AS "averageRating",
                COUNT(*)::int AS "reviewCount"
         FROM reviews`
      );
      const summary = rows[0] ?? { averageRating: 0, reviewCount: 0 };
      ApiResponse.success({
        res,
        message: 'Ringkasan ulasan berhasil diambil',
        data: {
          averageRating: Number(summary.averageRating),
          reviewCount: Number(summary.reviewCount),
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
        pool.query<RowDataPacket[]>('SELECT COUNT(*)::int AS total FROM reviews'),
        pool.query<ReviewRow[]>(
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
      const [rows] = await pool.query<ReviewRow[]>(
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
        await pool.query<ResultSetHeader>(
          `INSERT INTO reviews (id, user_id, rating, comment)
           VALUES (?, ?, ?, ?)`,
          [id, userId, data.rating, data.comment]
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

      await pool.query<ResultSetHeader>(
        `UPDATE reviews
         SET rating = ?, comment = ?, updated_at = NOW()
         WHERE id = ? AND user_id = ?`,
        [data.rating, data.comment, req.params.id, userId]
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

      await pool.query<ResultSetHeader>(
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

  private async findById(id: string): Promise<ReviewRow | null> {
    const [rows] = await pool.query<ReviewRow[]>(
      `${REVIEW_SELECT}
       WHERE r.id = ?
       LIMIT 1`,
      [id]
    );
    return rows[0] ?? null;
  }
}

export const reviewController = new ReviewController();
