import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';

// Gives everyone who is signed in a live connection, as API.md describes.
export function openLiveFeed(server, { redis, subscriber, jwtSecret }) {
  // Only WebSockets. The other way, long polling, breaks when more than one copy of this service runs.
  const io = new Server(server, { transports: ['websocket'] });

  // The same check as in the other services: we signed the token, it hasn't expired, and it isn't signed out.
  // shortcut: this runs when someone connects, so signing out doesn't close what is already open. Repeat it on a timer if that matters.
  io.use(async (socket, next) => {
    try {
      const { sub, jti } = jwt.verify(socket.handshake.auth.token, jwtSecret, { algorithms: ['HS256'] });
      if (await redis.exists(`revoked:${jti}`)) throw new Error('signed out');
      socket.data.userId = sub;
      next();
    } catch {
      next(new Error('Not signed in'));
    }
  });

  // Every person has a room named after their id, so all their open tabs receive the same.
  io.on('connection', (socket) => socket.join(socket.data.userId));

  // post-service announces every change to a post on this channel. Every copy of this service hears all of them,
  // and passes each one on to the people who are connected to it.
  subscriber.subscribe('post-events');
  subscriber.on('message', (channel, message) => {
    try {
      const { type, post, audience } = JSON.parse(message);
      // Socket.IO sends to everyone when the list of rooms is empty, so stop here.
      if (audience.length === 0) return;
      io.to(audience).emit(type, post);
    } catch (err) {
      console.error('Ignored a broken message on post-events:', err.message);
    }
  });

  return io;
}
