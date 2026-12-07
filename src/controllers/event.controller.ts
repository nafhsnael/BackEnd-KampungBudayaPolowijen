import { Request, Response, NextFunction } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { randomUUID } from 'crypto';
import pool from '../config/database';
import { cloudinaryStorageService, deleteStoredImage } from '../services/cloudinary-storage.service';
import { storageService } from '../services/storage.service';
import { ApiResponse } from '../utils/response.util';
import { BadRequestError, NotFoundError } from '../errors/app.error';
import { CreateEventSchema, EventListQuerySchema, UpdateEventSchema } from '../dtos/event.dto';
import { parseValidatedInput } from '../utils/validation.util';

interface EventRow extends RowDataPacket {
  id: string;
  name: string;
  description: string;
  event_date: string;
  capacity: string;
  price: string;
  poster_url: string | null;
  status: string;
  iconKey: string;
  created_at: Date;
  updated_at: Date;
}

async function uploadEventPoster(file: Express.Multer.File): Promise<string | null> {
  try {
    const uploadResult = await cloudinaryStorageService.uploadFile(file, {
      folder: 'events',
      filenamePrefix: 'event-poster',
    });
    return uploadResult.url;
  } catch (cloudinaryError) {
    try {
      const uploadResult = await storageService.uploadFile(file, {
        folder: 'events',
        filenamePrefix: 'event-poster',
      });
      return uploadResult.url;
    } catch (blobError) {
      console.warn(
        'Event poster upload skipped; Cloudinary and Vercel Blob are unavailable:',
        blobError instanceof Error ? blobError.message : String(blobError)
      );
      return null;
    }
  }
}

export class EventController {
  /**
   * List Events
   * GET /api/events
   */
  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { status, search } = parseValidatedInput(EventListQuerySchema, req.query);
      const clauses: string[] = [];
      const values: any[] = [];

      if (status && status !== 'Semua') {
        clauses.push('status = ?');
        values.push(status);
      }

      if (search) {
        clauses.push('(name LIKE ? OR description LIKE ?)');
        values.push(`%${search}%`, `%${search}%`);
      }

      const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const [rows] = await pool.query<EventRow[]>(
        `SELECT id, name, description, TO_CHAR(event_date, 'YYYY-MM-DD') AS "eventDate", capacity, price, 
                poster_url AS "posterUrl", status, icon_key AS "iconKey", created_at, updated_at
         FROM events ${whereSql} ORDER BY event_date ASC`,
        values
      );

      ApiResponse.success({
        res,
        message: 'Daftar Event berhasil diambil',
        data: rows,
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * Detail Event berdasarkan ID
   * GET /api/events/:id
   */
  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [rows] = await pool.query<EventRow[]>(
        `SELECT id, name, description, TO_CHAR(event_date, 'YYYY-MM-DD') AS "eventDate", capacity, price, 
                poster_url AS "posterUrl", status, icon_key AS "iconKey", created_at, updated_at
         FROM events WHERE id = ?`,
        [req.params.id]
      );

      if (rows.length === 0) {
        throw new NotFoundError('Event tidak ditemukan.');
      }

      ApiResponse.success({
        res,
        message: 'Detail Event berhasil diambil',
        data: rows[0],
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * Tambah Event baru + Upload Poster ke Cloudinary
   * POST /api/events
   * Form-Data: name, description, eventDate, capacity, price, poster=<binary>
   */
  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { name, description, eventDate, capacity, price, status, iconKey } = parseValidatedInput(CreateEventSchema, req.body);

      let posterUrl: string | null = null;

      // Upload poster event ke Cloudinary jika file dikirim
      if (req.file) {
        posterUrl = await uploadEventPoster(req.file);
      } else if (req.body.posterUrl) {
        posterUrl = req.body.posterUrl;
      }

      const id = randomUUID();
      const eventStatus = status || 'Upcoming';

      // Simpan URL Cloudinary langsung ke database MySQL
      await pool.query<ResultSetHeader>(
        `INSERT INTO events (id, name, description, event_date, capacity, price, poster_url, status, icon_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, name, description || null, eventDate, capacity || '50 Orang', price || 'Gratis', posterUrl, eventStatus, iconKey ?? 'event']
      );

      ApiResponse.success({
        res,
        statusCode: 201,
        message: 'Event berhasil dibuat dengan poster tersimpan di Cloudinary',
        data: {
          id,
          name,
          description,
          eventDate,
          capacity,
          price,
          posterUrl,
          status: eventStatus,
          iconKey: iconKey ?? 'event',
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * Update Event + Ganti Poster di Cloudinary
   * PUT /api/events/:id
   * Form-Data: name, description, eventDate, capacity, price, poster=<binary>
   */
  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = parseValidatedInput(UpdateEventSchema, req.body);
      if (Object.keys(parsed).length === 0 && !req.file) {
        throw new BadRequestError('Setidaknya satu data atau file poster harus diperbarui.');
      }

      const [existingRows] = await pool.query<EventRow[]>(
        `SELECT id, name, description, TO_CHAR(event_date, 'YYYY-MM-DD') AS event_date,
                capacity, price, poster_url, status, icon_key AS "iconKey"
         FROM events WHERE id = ?`,
        [req.params.id]
      );

      if (existingRows.length === 0) {
        throw new NotFoundError('Event tidak ditemukan.');
      }

      const existing = existingRows[0];
      let posterUrl: string | null = existing.poster_url;

      // 1. Jika ada upload file poster baru
      if (req.file) {
        posterUrl = await uploadEventPoster(req.file);
      } else if (parsed.posterUrl !== undefined) {
        posterUrl = parsed.posterUrl;
      }

      const name = parsed.name ?? existing.name;
      const description = parsed.description ?? existing.description;
      const eventDate = parsed.eventDate ?? existing.event_date;
      const capacity = parsed.capacity ?? existing.capacity;
      const price = parsed.price ?? existing.price;
      const status = parsed.status ?? existing.status;
      const iconKey = parsed.iconKey ?? existing.iconKey;

      // 2. Update record di database
      await pool.query<ResultSetHeader>(
        `UPDATE events SET name = ?, description = ?, event_date = ?, capacity = ?, 
                           price = ?, poster_url = ?, status = ?, icon_key = ?
         WHERE id = ?`,
        [name, description, eventDate, capacity, price, posterUrl, status, iconKey, req.params.id]
      );

      if (posterUrl !== existing.poster_url) {
        await deleteStoredImage(existing.poster_url);
      }

      ApiResponse.success({
        res,
        message: 'Data Event berhasil diperbarui',
        data: {
          id: req.params.id,
          name,
          description,
          eventDate,
          capacity,
          price,
          posterUrl,
          status,
          iconKey,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * Hapus Event + Hapus Poster dari Cloudinary atau Vercel Blob Storage
   * DELETE /api/events/:id
   */
  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [rows] = await pool.query<EventRow[]>(
        `SELECT id, poster_url FROM events WHERE id = ?`,
        [req.params.id]
      );

      if (rows.length === 0) {
        throw new NotFoundError('Event tidak ditemukan.');
      }

      const existing = rows[0];

      // 1. Hapus record dari MySQL
      await pool.query<ResultSetHeader>(`DELETE FROM events WHERE id = ?`, [req.params.id]);

      // 2. Hapus file poster dari Vercel Blob Storage jika ada
      await deleteStoredImage(existing.poster_url);

      ApiResponse.success({
        res,
        message: 'Event dan poster di Vercel Blob berhasil dihapus',
        data: null,
      });
    } catch (error) {
      next(error);
    }
  };
}

export const eventController = new EventController();

