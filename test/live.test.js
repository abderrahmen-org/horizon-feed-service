import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { openLiveFeed } from '../src/live.js';

const SECRET = 'test-secret';
const tokenFor = (id, options) => jwt.sign({ sub: id, name: id, role: 'student', jti: `token-of-${id}` }, SECRET, options);

// Stands in for Redis, where user-service keeps the tokens that are signed out.
const signedOut = new Set();
const redis = { exists: async (key) => Number(signedOut.has(key)) };

// Starts the service on a free port, and closes it when the test is over.
async function start(t) {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const io = openLiveFeed(server, { redis, jwtSecret: SECRET });
  t.after(() => io.close());
  return { io, url: `http://localhost:${server.address().port}` };
}

// Connects the way the apps do. `answer` becomes 'connected', or the reason why the service refuses.
function open(t, url, token) {
  const socket = connect(url, { transports: ['websocket'], auth: { token }, reconnection: false, forceNew: true });
  t.after(() => socket.close());
  const answer = new Promise((resolve) => {
    socket.on('connect', () => resolve('connected'));
    socket.on('connect_error', (err) => resolve(err.message));
  });
  return { socket, answer };
}

test('someone who is signed in gets a live connection', async (t) => {
  const { url } = await start(t);
  assert.equal(await open(t, url, tokenFor('lina')).answer, 'connected');
});

test('a wrong token is refused', async (t) => {
  const { url } = await start(t);
  const wrong = {
    'no token': undefined,
    'not a token': 'hello',
    'signed with another secret': jwt.sign({ sub: 'lina', jti: 'x' }, 'another-secret'),
    'not signed': jwt.sign({ sub: 'lina', jti: 'x' }, null, { algorithm: 'none' }),
    expired: tokenFor('lina', { expiresIn: -1 }),
  };
  for (const [why, token] of Object.entries(wrong)) {
    assert.equal(await open(t, url, token).answer, 'Not signed in', why);
  }
});

test('a signed-out token is refused', async (t) => {
  const { url } = await start(t);
  signedOut.add('revoked:token-of-omar');
  assert.equal(await open(t, url, tokenFor('omar')).answer, 'Not signed in');
});

test('all open tabs of a person receive the same, and nobody else does', async (t) => {
  const { io, url } = await start(t);
  const people = { tab1: 'lina', tab2: 'lina', other: 'omar2' };
  const received = {};
  for (const [tab, person] of Object.entries(people)) {
    const { socket, answer } = open(t, url, tokenFor(person));
    received[tab] = new Promise((resolve) => socket.once('news', resolve));
    await answer;
  }
  io.to('lina').emit('news', 'for Lina');
  io.emit('news', 'for everyone'); // the first news for Omar, so we know that he missed the one for Lina

  assert.equal(await received.tab1, 'for Lina');
  assert.equal(await received.tab2, 'for Lina');
  assert.equal(await received.other, 'for everyone');
});
