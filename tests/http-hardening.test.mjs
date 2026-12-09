import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

process.env.NODE_ENV = 'production';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.API_RATE_LIMIT_MAX = '100';
process.env.AUTH_RATE_LIMIT_MAX = '2';
process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@127.0.0.1:5432/postgres';

const originalConsole = {
  log: console.log,
  warn: console.warn,
  error: console.error,
};
const loggedLines = [];
console.log = (...values) => loggedLines.push(values.join(' '));
console.warn = (...values) => loggedLines.push(values.join(' '));
console.error = (...values) => loggedLines.push(values.join(' '));

const [
  appModule,
  roleModule,
  errorModule,
  validationModule,
  validationUtilModule,
  eventDtoModule,
  umkmDtoModule,
  packageDtoModule,
  routineScheduleDtoModule,
  databaseModule,
  responseUtilModule,
  appErrorModule,
  zodModule,
  packageControllerModule,
] = await Promise.all([
  import('../dist/app.js'),
  import('../dist/middlewares/role.middleware.js'),
  import('../dist/middlewares/error.middleware.js'),
  import('../dist/middlewares/validate.middleware.js'),
  import('../dist/utils/validation.util.js'),
  import('../dist/dtos/event.dto.js'),
  import('../dist/dtos/umkm.dto.js'),
  import('../dist/dtos/package.dto.js'),
  import('../dist/dtos/routine-schedule.dto.js'),
  import('../dist/config/database.js'),
  import('../dist/utils/response.util.js'),
  import('../dist/errors/app.error.js'),
  import('zod'),
  import('../dist/controllers/package.controller.js'),
]);
const app = appModule.default.default ?? appModule.default;
const { requireAdmin } = roleModule;
const { globalErrorHandler } = errorModule;
const { validateBody } = validationModule;
const { parseValidatedInput } = validationUtilModule;
const { CreateEventSchema } = eventDtoModule;
const { CreateUmkmSchema, UpdateUmkmSchema } = umkmDtoModule;
const { CreatePackageSchema } = packageDtoModule;
const { CreateRoutineScheduleSchema } = routineScheduleDtoModule;
const { resolveSsl, secureConnectionString } = databaseModule;
const { ApiResponse } = responseUtilModule;
const { ValidationError } = appErrorModule;
const { packageController } = packageControllerModule;
const { z } = zodModule;
const databasePool = databaseModule.default.default ?? databaseModule.default;

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
  console.log = originalConsole.log;
  console.warn = originalConsole.warn;
  console.error = originalConsole.error;
});

test('health response includes a validated request ID and security headers', async () => {
  const response = await fetch(`${baseUrl}/health`, {
    headers: { 'X-Request-ID': 'smoke-test-123' },
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-request-id'), 'smoke-test-123');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('database health endpoint runs SELECT 1 and returns a safe failure response', async () => {
  const pool = databasePool;
  const originalQuery = pool.query;
  let capturedSql;
  pool.query = async (sql) => {
    capturedSql = sql;
    return [[], []];
  };

  try {
    const successResponse = await fetch(`${baseUrl}/api/health`);
    assert.equal(successResponse.status, 200);
    assert.deepEqual(await successResponse.json(), { ok: true });
    assert.match(capturedSql, /SELECT 1/i);

    pool.query = async () => {
      throw new Error('postgres://private-user:private-password@private-host');
    };
    const failureResponse = await fetch(`${baseUrl}/api/health`);
    const failureBody = await failureResponse.json();
    assert.equal(failureResponse.status, 503);
    assert.deepEqual(failureBody, {
      ok: false,
      error: 'Database connection failed',
    });
    assert.ok(!JSON.stringify(failureBody).includes('private-password'));
  } finally {
    pool.query = originalQuery;
  }
});

test('public package query uses a PostgreSQL boolean predicate', async () => {
  const pool = databasePool;
  const originalQuery = pool.query;
  let capturedSql;
  pool.query = async (sql) => {
    capturedSql = sql;
    return [[], []];
  };
  const response = {
    statusCode: 200,
    body: undefined,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  try {
    await packageController.listPublic({}, response, (error) => {
      if (error) throw error;
    });
    assert.match(capturedSql, /WHERE is_active IS TRUE/i);
    assert.deepEqual(response.body.data, []);
  } finally {
    pool.query = originalQuery;
  }
});

test('configured frontend origins may read the request ID header', async () => {
  const response = await fetch(`${baseUrl}/health`, {
    headers: { Origin: 'http://localhost:3000' },
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:3000');
  assert.match(response.headers.get('access-control-expose-headers'), /X-Request-ID/i);
});

test('Flutter Web localhost origins with dynamic ports are allowed by CORS', async () => {
  const response = await fetch(`${baseUrl}/health`, {
    headers: { Origin: 'http://localhost:60330' },
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:60330');
});

test('Flutter Web API preflight allows auth headers and the requested method', async () => {
  const response = await fetch(`${baseUrl}/api/events`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:60330',
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': 'authorization,content-type',
    },
  });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://localhost:60330');
  assert.match(response.headers.get('access-control-allow-methods'), /GET/);
  assert.match(response.headers.get('access-control-allow-headers'), /authorization/i);
});

test('remote database connections verify TLS certificates', () => {
  const ca = '-----BEGIN CERTIFICATE-----\nexample\n-----END CERTIFICATE-----';
  assert.deepEqual(
    resolveSsl('postgresql://db.example.test:5432/app?sslmode=require'),
    { rejectUnauthorized: true },
  );
  assert.deepEqual(
    resolveSsl('postgresql://db.example.test:5432/app', ca),
    { rejectUnauthorized: true, ca },
  );
  assert.deepEqual(
    resolveSsl('postgresql://db.example.test:5432/app?sslmode=disable'),
    { rejectUnauthorized: true },
  );
  assert.equal(
    resolveSsl('postgresql://localhost:5432/app?sslmode=disable'),
    undefined,
  );
  const normalizedUrl = new URL(
    secureConnectionString(
      'postgresql://db.example.test/app?sslmode=no-verify&sslrootcert=%2Ftmp%2Froot.crt'
    ),
  );
  assert.equal(normalizedUrl.searchParams.has('sslmode'), false);
  assert.equal(normalizedUrl.searchParams.has('sslrootcert'), false);
});

test('untrusted request IDs are replaced and sensitive headers are not logged', async () => {
  const response = await fetch(`${baseUrl}/health`, {
    headers: {
      'X-Request-ID': 'invalid request id',
      Authorization: 'Bearer do-not-log-this-token',
      Cookie: 'session=do-not-log-this-cookie',
    },
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get('x-request-id'), /^[0-9a-f-]{36}$/i);
  assert.ok(loggedLines.length > 0);
  assert.ok(loggedLines.every((line) => !line.includes('do-not-log-this')));
});

test('malformed JSON returns 400 and invalid login input returns validation details', async () => {
  const malformedResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email":',
  });
  assert.equal(malformedResponse.status, 400);

  const invalidResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'not-an-email', password: '123' }),
  });
  const invalidBody = await invalidResponse.json();
  assert.equal(invalidResponse.status, 400);
  assert.equal(invalidBody.message, 'Validation failed');
  assert.ok(Array.isArray(invalidBody.errors));
  assert.ok(invalidBody.errors.some((issue) => issue.field === 'email'));
});

test('validation errors are logged without request body contents', () => {
  const response = {
    statusCode: 200,
    body: undefined,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const privateComment = 'private review content';
  const safeCategory = ' UMKM ';

  globalErrorHandler(
    new ValidationError([{ field: 'category', message: 'Required' }]),
    {
      requestId: 'validation-test',
      method: 'POST',
      originalUrl: '/api/reviews',
      body: { category: safeCategory, rating: 5, comment: privateComment },
    },
    response,
    () => {},
  );

  assert.equal(response.statusCode, 400);
  assert.equal(response.body.message, 'Validation failed');
  assert.deepEqual(response.body.errors, [
    { field: 'category', message: 'Required' },
  ]);
  const validationLog = loggedLines.find((line) =>
    line.includes('validation-test'),
  );
  assert.ok(validationLog?.includes('"validationDetails"'));
  assert.ok(validationLog?.includes('"validationBody"'));
  assert.ok(validationLog?.includes(safeCategory));
  assert.ok(validationLog?.includes('"commentLength"'));
  assert.ok(!validationLog?.includes(privateComment));
});

test('validation middleware accepts and normalizes valid input', async () => {
  const middleware = validateBody(z.object({ name: z.string().trim().min(1) }));
  const req = { body: { name: '  Polowijen  ' } };
  let nextError;

  await new Promise((resolve) => {
    middleware(req, {}, (error) => {
      nextError = error;
      resolve();
    });
  });

  assert.equal(nextError, undefined);
  assert.deepEqual(req.body, { name: 'Polowijen' });
});

test('event and UMKM payloads are normalized and invalid values become validation errors', () => {
  const event = parseValidatedInput(CreateEventSchema, {
    name: '  Festival  ',
    eventDate: '2026-04-04',
    posterUrl: null,
  });
  assert.equal(event.name, 'Festival');

  const umkm = parseValidatedInput(CreateUmkmSchema, {
    name: '  Kerajinan  ',
    category: '  Seni  ',
    price: '12500',
    whatsappNumber: '  +62 812-3456-7890  ',
  });
  assert.equal(umkm.name, 'Kerajinan');
  assert.equal(umkm.category, 'Seni');
  assert.equal(umkm.price, 12500);
  assert.equal(umkm.whatsappNumber, '+62 812-3456-7890');
  assert.equal(
    parseValidatedInput(CreateUmkmSchema, {
      name: 'Item',
      category: 'Seni',
      whatsappNumber: '',
    }).whatsappNumber,
    null,
  );
  assert.equal(
    parseValidatedInput(UpdateUmkmSchema, { whatsappNumber: '' }).whatsappNumber,
    null,
  );

  assert.throws(
    () => parseValidatedInput(CreateEventSchema, { name: ' ', eventDate: '2026-04-04' }),
    (error) => error.statusCode === 400 && error.errors.some((issue) => issue.field === 'name'),
  );
  assert.throws(
    () => parseValidatedInput(CreateUmkmSchema, { name: 'Item', category: 'Seni', price: '-1' }),
    (error) => error.statusCode === 400 && error.errors.some((issue) => issue.field === 'price'),
  );
  assert.throws(
    () => parseValidatedInput(CreateUmkmSchema, {
      name: 'Item',
      category: 'Seni',
      whatsappNumber: 'wa.me/628123',
    }),
    (error) => error.statusCode === 400 && error.errors.some((issue) => issue.field === 'whatsappNumber'),
  );
});

test('UMKM list pagination accepts bounded page parameters', () => {
  const { UmkmListQuerySchema } = umkmDtoModule;
  assert.deepEqual(
    parseValidatedInput(UmkmListQuerySchema, {
      page: '2',
      per_page: '50',
      category: 'Kuliner',
    }),
    { page: 2, per_page: 50, category: 'Kuliner' },
  );
  assert.throws(
    () => parseValidatedInput(UmkmListQuerySchema, { page: '0', per_page: '500' }),
    (error) => error.statusCode === 400,
  );
});

test('success responses include pagination metadata only when provided', () => {
  const response = {
    statusCode: 0,
    body: undefined,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  ApiResponse.success({
    res: response,
    message: 'Paginated data',
    data: [],
    meta: { page: 1, per_page: 50, total: 0 },
  });

  assert.deepEqual(response.body.meta, { page: 1, per_page: 50, total: 0 });
});

test('package payloads apply defaults and reject invalid prices', () => {
  const packageData = parseValidatedInput(CreatePackageSchema, {
    name: '  Sambang Kampung  ',
    price: '125000',
  });

  assert.equal(packageData.name, 'Sambang Kampung');
  assert.equal(packageData.price, 125000);
  assert.equal(packageData.isActive, true);

  const multipartPackage = parseValidatedInput(CreatePackageSchema, {
    name: 'Paket Foto',
    price: '125000',
    isActive: 'false',
  });
  assert.equal(multipartPackage.isActive, false);

  assert.throws(
    () => parseValidatedInput(CreatePackageSchema, { name: 'Paket', price: '-1' }),
    (error) => error.statusCode === 400 && error.errors.some((issue) => issue.field === 'price'),
  );
});

test('routine schedule payloads normalize values and reject unsupported weekdays', () => {
  const schedule = parseValidatedInput(CreateRoutineScheduleSchema, {
    name: '  Sarasehan Budaya  ',
    day: 'Jumat',
    capacity: '20 Orang',
    price: 'Rp 50.000',
  });

  assert.equal(schedule.name, 'Sarasehan Budaya');
  assert.equal(schedule.day, 'Jumat');
  assert.throws(
    () => parseValidatedInput(CreateRoutineScheduleSchema, {
      name: 'Sarasehan',
      day: 'Hari Libur',
    }),
    (error) => error.statusCode === 400 && error.errors.some((issue) => issue.field === 'day'),
  );
});

test('protected admin and upload routes return 401 without a token', async () => {
  const adminResponse = await fetch(`${baseUrl}/api/admin/dashboard/stats`);
  const packagesResponse = await fetch(`${baseUrl}/api/admin/packages`);
  const schedulesResponse = await fetch(`${baseUrl}/api/admin/routine-schedules`);
  const uploadResponse = await fetch(`${baseUrl}/api/upload`, { method: 'POST' });

  assert.equal(adminResponse.status, 401);
  assert.equal(packagesResponse.status, 401);
  assert.equal(schedulesResponse.status, 401);
  assert.equal(uploadResponse.status, 401);
});

test('non-admin users are rejected with 403', () => {
  let receivedError;
  requireAdmin({ auth: { role: 'user' } }, {}, (error) => {
    receivedError = error;
  });

  assert.equal(receivedError.statusCode, 403);
});

test('unknown paths return 404 and disallowed origins return 403', async () => {
  const notFoundResponse = await fetch(`${baseUrl}/api/not-a-route`);
  const corsResponse = await fetch(`${baseUrl}/health`, {
    headers: { Origin: 'https://not-allowed.example' },
  });

  assert.equal(notFoundResponse.status, 404);
  assert.equal(corsResponse.status, 403);
});

test('unexpected errors return a sanitized 500 in production', () => {
  const response = {
    headersSent: false,
    statusCode: 0,
    body: undefined,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  globalErrorHandler(
    new Error('private database details'),
    { requestId: 'smoke-test-500' },
    response,
    () => {},
  );

  assert.equal(response.statusCode, 500);
  assert.equal(response.body.message, 'Internal Server Error');
  assert.ok(!JSON.stringify(response.body).includes('private database details'));
  assert.ok(loggedLines.some((line) => line.includes('private database details')));
});

test('sensitive endpoints return 429 after the configured limit', async () => {
  const statuses = [];

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'invalid', password: '123' }),
    });
    statuses.push(response.status);
  }

  assert.ok(statuses.includes(429), `Expected a 429 response, received ${statuses.join(', ')}`);

  const malformedResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email":',
  });
  assert.equal(malformedResponse.status, 429);
});

test('the general API limiter returns 429 after its configured limit', async () => {
  let finalStatus;

  for (let attempt = 0; attempt < 105; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/not-a-route`);
    finalStatus = response.status;
  }

  assert.equal(finalStatus, 429);

  const malformedResponse = await fetch(`${baseUrl}/api/not-a-route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"invalid":',
  });
  assert.equal(malformedResponse.status, 429);
});

test('auth routes use their dedicated limiter after the general API limit is exhausted', async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'invalid', password: '123' }),
  });
  const body = await response.json();

  assert.equal(response.status, 429);
  assert.equal(
    body.message,
    'Terlalu banyak percobaan autentikasi. Silakan coba lagi nanti.',
  );
});
