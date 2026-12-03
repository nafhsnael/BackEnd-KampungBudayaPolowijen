import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { QueryResultRow } from 'pg';
import { pool } from '../config/database';
import { env } from '../config/env';
import { HttpError } from '../errors';
import { loginSchema, registerSchema } from '../dtos';
import { requireAuth } from '../middleware/auth';

interface UserRow extends QueryResultRow {
  id: string;
  email: string | null;
  full_name: string | null;
  password_hash: string | null;
  avatar_url: string | null;
  status: string | null;
}

const router = Router();

function publicUser(user: UserRow) {
  return {
    id: user.id,
    name: user.full_name,
    email: user.email,
    photo_url: user.avatar_url,
  };
}

router.post('/register', async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const id = randomUUID();
    const passwordHash = await bcrypt.hash(input.password, 12);

    await pool.query(
      `INSERT INTO users (id, email, password_hash, full_name, role, status)
       VALUES ($1::uuid, $2, $3, $4, 'user', 'Aktif')`,
      [id, input.email, passwordHash, input.name],
    );

    const { rows } = await pool.query<UserRow>(
      'SELECT id, email, full_name, password_hash, avatar_url, status FROM users WHERE id = $1::uuid',
      [id],
    );
    res.status(201).json({ data: { user: publicUser(rows[0]) } });
  } catch (error) {
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const { rows } = await pool.query<UserRow>(
      `SELECT id, email, full_name, password_hash, avatar_url, status
       FROM users WHERE email = $1 LIMIT 1`,
      [input.email],
    );
    const user = rows[0];
    if (!user?.email || !user.password_hash || !(await bcrypt.compare(input.password, user.password_hash))
      || user.status !== 'Aktif') {
      throw new HttpError(401, 'Email atau password salah');
    }

    const accessToken = jwt.sign(
      { userId: user.id, email: user.email },
      env.JWT_SECRET,
      { subject: user.id, jwtid: randomUUID(), expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] },
    );
    res.json({ data: { user: publicUser(user), access_token: accessToken } });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    const token = req.mobileUser;
    if (!token?.jti || !token.exp) throw new HttpError(401, 'Token autentikasi tidak valid');
    await pool.query(
      `INSERT INTO revoked_tokens (token_id, expires_at) VALUES ($1, $2)
       ON CONFLICT (token_id) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
      [token.jti, new Date(token.exp * 1000)],
    );
    await pool.query('DELETE FROM revoked_tokens WHERE expires_at <= CURRENT_TIMESTAMP');
    res.json({ data: null });
  } catch (error) {
    next(error);
  }
});

export default router;
