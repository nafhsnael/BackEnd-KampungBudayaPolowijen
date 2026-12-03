import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { randomUUID } from 'crypto';
import pool from '../config/database';
import { User } from '../models/user.model';
import { IUserRepository } from './user.repository.interface';

/**
 * Tipe internal yang merepresentasikan baris dari tabel `users` (PostgreSQL).
 * `pg` mengembalikan nama kolom apa adanya (lowercase snake_case).
 */
interface UserRow extends RowDataPacket {
  id:            string;
  email:         string;
  password_hash: string | null;
  full_name:     string;
  username?:     string | null;
  role_title?:   string | null;
  role:          'user' | 'admin';
  status?:       'Aktif' | 'Suspended';
  google_id:     string | null;
  avatar_url:    string | null;
  created_at:    Date;
  updated_at:    Date;
}

/** Map baris DB ke domain model User */
function mapRowToUser(row: UserRow): User {
  return {
    id:        row.id,
    email:     row.email,
    fullName:  row.full_name,
    username:  row.username ?? row.email.split('@')[0],
    roleTitle: row.role_title ?? (row.role === 'admin' ? 'Super Admin' : 'User'),
    role:      row.role,
    access:    row.role,
    status:    row.status ?? 'Aktif',
    password:  row.password_hash?.trim() || undefined,
    googleId:  row.google_id   ?? undefined,
    avatarUrl: row.avatar_url  ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SELECT_FIELDS = `
  id, email, password_hash, full_name,
  username, role_title, role, status,
  google_id, avatar_url, created_at, updated_at
`;

export class UserRepository implements IUserRepository {
  /**
   * Cari user berdasarkan email.
   */
  async findByEmail(email: string): Promise<User | null> {
    const sql = `
      SELECT ${SELECT_FIELDS}
      FROM users
      WHERE LOWER(TRIM(email)) = LOWER(TRIM(?))
      LIMIT 1
    `;
    const [rows] = await pool.query<UserRow[]>(sql, [email]);
    return rows.length > 0 ? mapRowToUser(rows[0]) : null;
  }

  /**
   * Cari user berdasarkan username.
   */
  async findByUsername(username: string): Promise<User | null> {
    const sql = `
      SELECT ${SELECT_FIELDS}
      FROM users
      WHERE LOWER(TRIM(username)) = LOWER(TRIM(?))
      LIMIT 1
    `;
    const [rows] = await pool.query<UserRow[]>(sql, [username]);
    return rows.length > 0 ? mapRowToUser(rows[0]) : null;
  }

  /**
   * Cari user berdasarkan primary key ID.
   */
  async findById(id: string): Promise<User | null> {
    const sql = `
      SELECT ${SELECT_FIELDS}
      FROM users
      WHERE id = ?
      LIMIT 1
    `;
    const [rows] = await pool.query<UserRow[]>(sql, [id]);
    return rows.length > 0 ? mapRowToUser(rows[0]) : null;
  }

  /**
   * Cari user berdasarkan Google OAuth Subject ID.
   */
  async findByGoogleId(googleId: string): Promise<User | null> {
    const sql = `
      SELECT ${SELECT_FIELDS}
      FROM users
      WHERE google_id = ?
      LIMIT 1
    `;
    const [rows] = await pool.query<UserRow[]>(sql, [googleId]);
    return rows.length > 0 ? mapRowToUser(rows[0]) : null;
  }

  /**
   * Buat user baru di database.
   */
  async create(userData: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User> {
    const newId = randomUUID();
    const sql = `
      INSERT INTO users (id, email, password_hash, full_name, username, role_title, role, status, google_id, avatar_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await pool.query<ResultSetHeader>(sql, [
      newId,
      userData.email,
      userData.password   ?? null,
      userData.fullName,
      userData.username   ?? userData.email.split('@')[0],
      userData.roleTitle  ?? (userData.role === 'admin' ? 'Super Admin' : 'User'),
      userData.role       ?? 'user',
      userData.status     ?? 'Aktif',
      userData.googleId   ?? null,
      userData.avatarUrl  ?? null,
    ]);

    const created = await this.findById(newId);
    if (!created) {
      throw new Error('Failed to retrieve newly created user');
    }
    return created;
  }
}
