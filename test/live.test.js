import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { createServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { io as connect } from 'socket.io-client';
import { openLiveFeed } from '../src/live.js';

const SECRET = 'test-secret';
const tokenFor = (id, options) => jwt.sign({ sub: id, name: id, role: 'student', jti: `token-of-${id}` }, SECRET, options);

// Stands in for Redis: the tokens that are signed out, and the channel where post-service announces its changes.
class FakeRedis extends EventEmitter {
  keys = new Set();
  channels = new Set();
  async exists(key) { return Number(this.keys.has(key)); }
  async subscribe(channel) { this.channels.add(channel); }
  publish(channel, message) { if (this.channels.has(channel)) this.emit('message', channel, message); }
  announce(type, id, audience) { this.publish('post-events', JSON.stringify({ type, post: { id }, audience })); }
}

// Starts the service on a free port, and closes it when the test is over.
async function start(t, redis = new FakeRedis()) {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const io = openLiveFeed(server, { redis, subscriber: redis, jwtSecret: SECRET });
  t.after(() => io.close());
  return { io, redis, url: `http://localhost:${server.address().port}` };
}

// Connects the way the apps do. `answer` becomes 'connected', or the reason why the service refuses.
// `received` becomes the list of changes up to the post "last". It stops waiting after 2 seconds, so a missing change fails the test.
function open(t, url, token) {
  const socket = connect(url, { transports: ['websocket'], auth: { token }, reconnection: false, forceNew: true });
  t.after(() => socket.close());
  const answer = new Promise((resolve) => {
    socket.on('connect', () => resolve('connected'));
    socket.on('connect_error', (err) => resolve(err.message));
  });
  const received = new Promise((resolve) => {
    const changes = [];
    socket.onAny((type, post) => {
      changes.push(`${type} ${post.id}`);
      if (post.id === 'last') resolve(changes);
    });
    setTimeout(resolve, 2000, changes).unref();
  });
  return { socket, answer, received };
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
  const { url, redis } = await start(t);
  redis.keys.add('revoked:token-of-omar');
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

test('a change reaches its audience, and nobody else', async (t) => {
  const { url, redis } = await start(t);
  const lina = open(t, url, tokenFor('lina'));
  const omar = open(t, url, tokenFor('omar'));
  await Promise.all([lina.answer, omar.answer]);

  redis.announce('post.created', 'for-lina', ['lina', 'sami']);
  redis.announce('post.updated', 'last', ['lina', 'omar']);

  assert.deepEqual(await lina.received, ['post.created for-lina', 'post.updated last']);
  assert.deepEqual(await omar.received, ['post.updated last']);
});

test('a broken message reaches nobody, and the service keeps working', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const { url, redis } = await start(t);
  const lina = open(t, url, tokenFor('lina'));
  await lina.answer;

  redis.publish('post-events', 'not json');
  redis.publish('post-events', JSON.stringify({ type: 'post.created', post: { id: 'no-audience' } }));
  redis.announce('post.created', 'empty-audience', []);
  redis.announce('post.created', 'last', ['lina']);

  assert.deepEqual(await lina.received, ['post.created last']);
  assert.equal(log.mock.callCount(), 2);
});

test('with two copies of the service, everyone still receives each change once', async (t) => {
  const redis = new FakeRedis();
  const first = await start(t, redis);
  const second = await start(t, redis);
  const lina = open(t, first.url, tokenFor('lina'));
  const omar = open(t, second.url, tokenFor('omar'));
  await Promise.all([lina.answer, omar.answer]);

  redis.announce('post.created', 'new', ['lina', 'omar']);
  redis.announce('post.updated', 'last', ['lina', 'omar']);

  assert.deepEqual(await lina.received, ['post.created new', 'post.updated last']);
  assert.deepEqual(await omar.received, ['post.created new', 'post.updated last']);
});
