import 'dotenv/config';
import { Pool, QueryResult } from 'pg';

/**
 * Postgres (Supabase) connection pool.
 *
 * Dibuat meniru gaya mysql2 supaya repository lama tetap jalan:
 *   const [rows] = await pool.query<Row[]>('SELECT ... WHERE id = ?', [id]);
 *   const [res]  = await pool.query<ResultSetHeader>('UPDATE ...', [...]); // res.affectedRows
 *
 * Placeholder `?` otomatis diubah ke $1, $2, ... dan backtick ke tanda kutip ganda.
 * Catatan: sintaks khusus MySQL (ON DUPLICATE KEY, DATE_FORMAT, uuid(), dll.)
 * tetap harus diubah manual ke versi Postgres.
 */
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL belum diatur (gunakan connection string Session pooler Supabase)');
}

const rawPool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false }, // Supabase mewajibkan SSL
max: Number(process.env.DB_POOL_MAX ?? 10),
});

function toPg(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`).replace(/`/g, '"');
}

type Executor = { query: (text: string, values?: any[]) => Promise<QueryResult<any>> };

async function run<T = any>(executor: Executor, sql: string, params: unknown[] = []): Promise<[T, unknown]> {
  const res = await executor.query(toPg(sql), params as any[]);
  if (res.command === 'SELECT') {
    return [res.rows as unknown as T, res.fields];
  }
  // INSERT / UPDATE / DELETE: bentuk mirip ResultSetHeader milik mysql2
  return [{ affectedRows: res.rowCount ?? 0, insertId: 0 } as unknown as T, undefined];
}

async function query<T = any>(sql: string, params: unknown[] = []): Promise<[T, unknown]> {
  return run<T>(rawPool, sql, params);
}

async function getConnection() {
  const client = await rawPool.connect();
  return {
    query: <T = any>(sql: string, params: unknown[] = []) => run<T>(client, sql, params),
    execute: <T = any>(sql: string, params: unknown[] = []) => run<T>(client, sql, params),
    beginTransaction: () => client.query('BEGIN'),
    commit: () => client.query('COMMIT'),
    rollback: () => client.query('ROLLBACK'),
    ping: () => client.query('SELECT 1'),
    release: () => client.release(),
  };
}

const pool = {
  query,
  execute: query,
  getConnection,
  end: () => rawPool.end(),
};

/**
 * Uji koneksi saat startup (dipanggil dari server.ts).
 */
export async function testDatabaseConnection(): Promise<void> {
  try {
    await rawPool.query('SELECT 1');
    console.log('✅ Supabase (Postgres) connected successfully');
  } catch (error) {
    console.error('❌ Failed to connect to Postgres:', error);
    throw error;
  }
}


export default pool;