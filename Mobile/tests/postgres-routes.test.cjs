const test = require('node:test');
const assert = require('node:assert/strict');

process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/test?sslmode=require';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-tests';
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'http://localhost:3000';

const { pool } = require('../dist/config/database');
const app = require('../dist/app').default;

async function withServer(t, queryHandler) {
  const originalQuery = pool.query;
  pool.query = queryHandler;
  const server = await new Promise((resolve) => {
    const listeningServer = app.listen(0, '127.0.0.1', () => resolve(listeningServer));
  });
  t.after(async () => {
    pool.query = originalQuery;
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('UMKM keeps paginated JSON shape and falls back to image_urls arrays', async (t) => {
  const baseUrl = await withServer(t, async (sql, values) => {
    if (sql.includes('COUNT(*) AS total FROM umkm')) {
      assert.deepEqual(values, ['Budaya', '%batik%']);
      return { rows: [{ total: '11' }], rowCount: 1 };
    }
    if (sql.includes('FROM umkm u') && sql.includes('LIMIT $4 OFFSET $5')) {
      assert.deepEqual(values, [null, 'Budaya', '%batik%', 5, 5]);
      assert.match(sql, /u\.name ILIKE \$3/);
      return {
        rows: [{
          id: '550e8400-e29b-41d4-a716-446655440000',
          name: 'Batik Polowijen',
          category: 'Budaya',
          description: null,
          price: '12500',
          cover_url: 'cover.jpg',
          image_urls: ['array-image.jpg'],
          craftsman_name: null,
          whatsapp_number: null,
          is_wishlisted: false,
        }],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM umkm_images')) {
      assert.deepEqual(values, [['550e8400-e29b-41d4-a716-446655440000']]);
      return { rows: [], rowCount: 0 };
    }
    throw new Error(`Unexpected query: ${sql}`);
  });

  const response = await fetch(`${baseUrl}/api/v1/umkm?page=2&per_page=5&category=Budaya&q=batik`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    data: [{
      id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Batik Polowijen',
      category: 'Budaya',
      description: null,
      price: 12500,
      cover_url: 'cover.jpg',
      craftsman_name: null,
      whatsapp_number: null,
      is_wishlisted: false,
      images: ['array-image.jpg', 'cover.jpg'],
    }],
    meta: { page: 2, per_page: 5, total: 11 },
  });
});

test('content endpoints retain response fields and convert PostgreSQL numeric values', async (t) => {
  const baseUrl = await withServer(t, async (sql) => {
    if (sql.includes('FROM events')) {
      assert.match(sql, /event_date::text AS "eventDate"/);
      assert.match(sql, /icon_key AS "iconKey"/);
      return {
        rows: [{
          id: 'event-1',
          name: 'Festival',
          description: null,
          eventDate: '2025-08-01',
          capacity: null,
          price: null,
          posterUrl: null,
          iconKey: 'dance',
          status: 'Upcoming',
        }],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM packages')) {
      return {
        rows: [{
          id: 'package-1',
          name: 'Paket Budaya',
          description: null,
          duration: null,
          capacity: null,
          price: '12500.50',
          imageUrl: null,
          isActive: true,
        }],
        rowCount: 1,
      };
    }
    if (sql.includes('FROM routine_schedules')) {
      assert.match(sql, /CASE day/);
      return {
        rows: [{
          id: 'schedule-1',
          name: 'Tari',
          day: 'Senin',
          startTime: '08:30',
          endTime: null,
          description: null,
          capacity: null,
          price: null,
          imageUrl: null,
        }],
        rowCount: 1,
      };
    }
    throw new Error(`Unexpected query: ${sql}`);
  });

  const events = await fetch(`${baseUrl}/api/v1/content/events`);
  assert.equal(events.status, 200);
  assert.deepEqual(await events.json(), {
    data: [{
      id: 'event-1',
      name: 'Festival',
      description: '',
      eventDate: '2025-08-01',
      capacity: '',
      price: '',
      posterUrl: null,
      iconKey: 'dance',
      status: 'Upcoming',
    }],
  });

  const packages = await fetch(`${baseUrl}/api/v1/content/packages`);
  assert.equal(packages.status, 200);
  assert.deepEqual(await packages.json(), {
    data: [{
      id: 'package-1',
      name: 'Paket Budaya',
      description: '',
      duration: '',
      capacity: '',
      price: 12500.5,
      imageUrl: null,
      isActive: true,
    }],
  });

  const schedules = await fetch(`${baseUrl}/api/v1/content/routine-schedules`);
  assert.equal(schedules.status, 200);
  assert.deepEqual(await schedules.json(), {
    data: [{
      id: 'schedule-1',
      name: 'Tari',
      day: 'Senin',
      startTime: '08:30',
      endTime: '',
      description: '',
      capacity: '',
      price: '',
      imageUrl: null,
    }],
  });
});
