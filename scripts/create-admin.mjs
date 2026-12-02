import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env"),
});

async function createAdmin() {
  const { DB_USER, DB_NAME, ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
  if (!DB_USER || !DB_NAME) {
    throw new Error("DB_USER and DB_NAME must be set in Backend/.env.");
  }
  if (!ADMIN_EMAIL || !ADMIN_NAME || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
    throw new Error(
      "Set ADMIN_EMAIL, ADMIN_NAME, and ADMIN_PASSWORD (minimum 12 characters) before running this command.",
    );
  }

  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: DB_USER,
    password: process.env.DB_PASSWORD || "",
    database: DB_NAME,
    charset: "utf8mb4",
  });

  try {
    await connection.execute(
      `INSERT INTO users (id, email, password_hash, full_name, role_title, role, status)
       VALUES (?, ?, ?, ?, 'Super Admin', 'admin', 'Aktif')`,
      [randomUUID(), ADMIN_EMAIL.trim().toLowerCase(), passwordHash, ADMIN_NAME.trim()],
    );
    console.log("Admin account created.");
  } finally {
    await connection.end();
  }
}

createAdmin().catch((error) => {
  console.error("Failed to create admin account:", error);
  process.exitCode = 1;
});
