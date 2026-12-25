import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

test('the health check answers ok', async () => {
  const res = await request(createApp()).get('/health').expect(200);
  assert.deepEqual(res.body, { status: 'ok' });
});
