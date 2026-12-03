import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@127.0.0.1:5432/postgres';
process.env.JWT_SECRET ??= 'test-jwt-secret';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const pool = require('../dist/config/database.js').default;
const { UserRepository } = require('../dist/repositories/user.repository.js');
const { AuthService } = require('../dist/services/auth.service.js');
const { PasswordUtil } = require('../dist/utils/password.util.js');

function validBcryptHash(password) {
  return bcrypt.hashSync(password, 10).replace(/^\$2[aby]\$/, '$2b$');
}

const MALFORMED_HASH = validBcryptHash('admin1234').slice(0, 39);

function pgUserRow(overrides = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@demo.com',
    password_hash: validBcryptHash('admin1234'),
    full_name: 'Demo Admin',
    username: 'admin',
    role_title: 'Super Admin',
    role: 'admin',
    status: 'Aktif',
    google_id: null,
    avatar_url: null,
    created_at: new Date('2026-01-01T00:00:00Z'),
    updated_at: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function stubPoolQuery(row, onQuery) {
  const originalQuery = pool.query;
  pool.query = async (sql, params) => {
    if (onQuery) {
      onQuery(sql, params);
    }
    return [[row], []];
  };
  return () => {
    pool.query = originalQuery;
  };
}

test('maps a pg snake_case row and logs in with a valid $2b$ admin hash', async () => {
  let captured;
  const restore = stubPoolQuery(pgUserRow(), (sql, params) => {
    captured = { sql, params };
  });

  try {
    const authService = new AuthService(new UserRepository());
    const result = await authService.login(
      { email: '  ADMIN@DEMO.COM  ', password: 'admin1234' },
      true,
    );

    assert.equal(result.user.id, '11111111-1111-4111-8111-111111111111');
    assert.equal(result.user.fullName, 'Demo Admin');
    assert.equal(result.user.roleTitle, 'Super Admin');
    assert.equal(result.user.role, 'admin');
    assert.equal(result.user.access, 'admin');
    assert.equal(result.user.status, 'Aktif');
    assert.equal(typeof result.accessToken, 'string');

    assert.match(
      captured.sql,
      /LOWER\(TRIM\(email\)\)\s*=\s*LOWER\(TRIM\(\?\)\)/i,
    );
    assert.deepEqual(captured.params, ['ADMIN@DEMO.COM']);
  } finally {
    restore();
  }
});

test('rejects a valid bcrypt hash that does not match the supplied password with a 401', async () => {
  const restore = stubPoolQuery(
    pgUserRow({ password_hash: validBcryptHash('different-password') }),
  );

  try {
    const authService = new AuthService(new UserRepository());
    await assert.rejects(
      authService.login({ email: 'admin@demo.com', password: 'admin1234' }, true),
      (error) => error.statusCode === 401 && error.message === 'Invalid email or password',
    );
  } finally {
    restore();
  }
});

test('rejects a truncated 39-character hash with a 401 instead of throwing', async () => {
  assert.equal(MALFORMED_HASH.length, 39);
  assert.equal(PasswordUtil.isBcryptHash(MALFORMED_HASH), false);

  const restore = stubPoolQuery(pgUserRow({ password_hash: MALFORMED_HASH }));

  try {
    const authService = new AuthService(new UserRepository());
    await assert.rejects(
      authService.login({ email: 'admin@demo.com', password: 'admin1234' }, true),
      (error) => error.statusCode === 401 && error.message === 'Invalid email or password',
    );
  } finally {
    restore();
  }
});

test('PasswordUtil compares $2b$ hashes and tolerates surrounding whitespace', async () => {
  const hash = validBcryptHash('admin1234');

  assert.ok(hash.startsWith('$2b$10$'));
  assert.equal(PasswordUtil.isBcryptHash(hash), true);
  assert.equal(await PasswordUtil.compare('admin1234', `  ${hash}\n`), true);
  assert.equal(await PasswordUtil.compare('wrong-password', hash), false);
});
