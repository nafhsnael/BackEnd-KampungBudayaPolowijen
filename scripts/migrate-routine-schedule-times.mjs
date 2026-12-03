import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env"),
});

const { Client } = pg;

async function migrateRoutineScheduleTimes() {
  const { DATABASE_URL } = process.env;
  if (!DATABASE_URL) {
    throw new Error("DATABASE_URL (Supabase connection string) must be set in Backend/.env.");
  }

  const client = new Client({
    connectionString: DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  try {
    await client.connect();
    await client.query("ALTER TABLE routine_schedules ADD COLUMN IF NOT EXISTS start_time TIME");
    await client.query("ALTER TABLE routine_schedules ADD COLUMN IF NOT EXISTS end_time TIME");
    console.log("Routine schedule time columns are ready.");
  } finally {
    await client.end();
  }
}

migrateRoutineScheduleTimes().catch((error) => {
  console.error("Failed to migrate routine schedule time columns:", error);
  process.exitCode = 1;
});
