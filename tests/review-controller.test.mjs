import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@127.0.0.1:5432/postgres';
process.env.DATABASE_SSL_CA ??= 'test-certificate';

const { ReviewController } = await import('../dist/controllers/review.controller.js');

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('review list returns a successful empty page when there are no reviews', async () => {
  const queries = [];
  const database = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes('COUNT(*)')) return [[{ total: 0 }], []];
      return [[], []];
    },
  };
  const controller = new ReviewController(database);
  const response = createResponse();
  let nextError;

  await controller.list(
    { query: {} },
    response,
    (error) => {
      nextError = error;
    },
  );

  assert.equal(nextError, undefined);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body.data, []);
  assert.deepEqual(response.body.meta, {
    page: 1,
    perPage: 10,
    total: 0,
    totalPages: 0,
    hasMore: false,
  });
  assert.match(queries[1], /LEFT JOIN users/);
});

test('review summary returns zero rating and seven zero-count days when empty', async () => {
  const database = {
    async query(sql) {
      if (sql.includes('AVG(rating)')) {
        return [[{ averageRating: 0, reviewCount: 0 }], []];
      }
      return [
        Array.from({ length: 7 }, (_, index) => ({
          date: `2026-12-0${index + 1}`,
          count: 0,
        })),
        [],
      ];
    },
  };
  const controller = new ReviewController(database);
  const response = createResponse();
  let nextError;

  await controller.summary(
    {},
    response,
    (error) => {
      nextError = error;
    },
  );

  assert.equal(nextError, undefined);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.data.averageRating, 0);
  assert.equal(response.body.data.reviewCount, 0);
  assert.equal(response.body.data.dailyCounts.length, 7);
  assert.ok(response.body.data.dailyCounts.every((day) => day.count === 0));
});
