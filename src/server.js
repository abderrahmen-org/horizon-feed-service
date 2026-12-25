import { Redis } from 'ioredis';
import { createApp } from './app.js';
import { openLiveFeed } from './live.js';

const { PORT = 3003, REDIS_URL = 'redis://localhost:6379', JWT_SECRET } = process.env;
if (!JWT_SECRET) throw new Error('Set JWT_SECRET. The service needs it to check the sign-in tokens.');

const server = createApp().listen(PORT, (err) => {
  if (err) throw err;
  console.log(`feed-service listening on ${PORT}`);
});
// Redis allows nothing else on a connection that listens to a channel, so that needs a connection of its own.
// It keeps trying until Redis is there. Without that setting, it would give up after about 10 seconds.
const redis = new Redis(REDIS_URL);
const io = openLiveFeed(server, { redis, subscriber: redis.duplicate({ maxRetriesPerRequest: null }), jwtSecret: JWT_SECRET });
// Docker and Kubernetes send SIGTERM before they stop a container: close the live connections, so the apps connect to another copy.
process.on('SIGTERM', () => io.close(() => process.exit(0)));
