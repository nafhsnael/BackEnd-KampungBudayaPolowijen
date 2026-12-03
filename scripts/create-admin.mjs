import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import pg from "pg";

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env"),
});

const { Client } = pg;

async function createAdmin() {
  const { DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
  if (!DATABASE_URL) {
    throw new Error("DATABASE_URL (Supabase connection string) must be set in Backend/.env.");
  }
  if (!ADMIN_EMAIL || !ADMIN_NAME || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
    throw new Error(
      "Set ADMIN_EMAIL, ADMIN_NAME, and ADMIN_PASSWORD (minimum 12 characters) before running this command.",
    );
  }

  const email = ADMIN_EMAIL.trim().toLowerCase();
  const fullName = ADMIN_NAME.trim();
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

  const client = new Client({
    connectionString: DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  try {
    await client.connect();
    await client.query(
      {
        text: `INSERT INTO users (id, email, password_hash, full_name, username, role_title, role, status)
               VALUES ($1, $2, $3, $4, $5, 'Super Admin', 'admin', 'Aktif')
               ON CONFLICT (email) DO UPDATE SET
                 password_hash = EXCLUDED.password_hash,
                 full_name = EXCLUDED.full_name,
                 role_title = 'Super Admin',
                 role = 'admin',
                 status = 'Aktif',
                 updated_at = CURRENT_TIMESTAMP`,
        values: [randomUUID(), email, passwordHash, fullName, email.split("@")[0]],
      },
    );
    console.log(`Admin account ready: ${email}`);
  } finally {
    await client.end();
  }
}

createAdmin().catch((error) => {
  console.error("Failed to create admin account:", error);
  process.exitCode = 1;
});
