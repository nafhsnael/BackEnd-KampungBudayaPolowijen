import { Router } from 'express';
import { QueryResultRow } from 'pg';
import { pool } from '../config/database';

interface EventRow extends QueryResultRow {
  id: string;
  name: string;
  description: string | null;
  eventDate: string;
  capacity: string | null;
  price: string | null;
  posterUrl: string | null;
  iconKey: string;
  status: string;
}

interface PackageRow extends QueryResultRow {
  id: string;
  name: string;
  description: string | null;
  duration: string | null;
  capacity: string | null;
  price: number | string;
  imageUrl: string | null;
  isActive: number | boolean;
}

interface RoutineScheduleRow extends QueryResultRow {
  id: string;
  name: string;
  day: string;
  startTime: string | null;
  endTime: string | null;
  description: string | null;
  capacity: string | null;
  price: string | null;
  imageUrl: string | null;
}

const router = Router();

router.get('/events', async (_req, res, next) => {
  try {
    const { rows } = await pool.query<EventRow>(
      `SELECT id, name, description,
              event_date::text AS "eventDate",
              capacity, price, poster_url AS "posterUrl",
              icon_key AS "iconKey", status
       FROM events
       ORDER BY event_date ASC, created_at DESC`,
    );
    res.json({
      data: rows.map((row) => ({
        ...row,
        description: row.description ?? '',
        capacity: row.capacity ?? '',
        price: row.price ?? '',
        iconKey: row.iconKey ?? 'event',
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/packages', async (_req, res, next) => {
  try {
    const { rows } = await pool.query<PackageRow>(
      `SELECT id, name, description, duration, capacity, price,
              image_url AS "imageUrl", is_active AS "isActive"
       FROM packages
       ORDER BY created_at DESC`,
    );
    res.json({
      data: rows.map((row) => ({
        ...row,
        description: row.description ?? '',
        duration: row.duration ?? '',
        capacity: row.capacity ?? '',
        price: Number(row.price),
        isActive: Boolean(row.isActive),
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/routine-schedules', async (_req, res, next) => {
  try {
    const { rows } = await pool.query<RoutineScheduleRow>(
      `SELECT id, name, day, to_char(start_time, 'HH24:MI') AS "startTime",
              to_char(end_time, 'HH24:MI') AS "endTime", description, capacity,
              price, image_url AS "imageUrl"
       FROM routine_schedules
       ORDER BY CASE day
                  WHEN 'Senin' THEN 1
                  WHEN 'Selasa' THEN 2
                  WHEN 'Rabu' THEN 3
                  WHEN 'Kamis' THEN 4
                  WHEN 'Jumat' THEN 5
                  WHEN 'Sabtu' THEN 6
                  WHEN 'Minggu' THEN 7
                  ELSE 8
                END, name ASC`,
    );
    res.json({
      data: rows.map((row) => ({
        ...row,
        startTime: row.startTime ?? '',
        endTime: row.endTime ?? '',
        description: row.description ?? '',
        capacity: row.capacity ?? '',
        price: row.price ?? '',
      })),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
