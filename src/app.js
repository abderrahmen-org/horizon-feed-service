import express from 'express';

// Builds the HTTP app. server.js starts it, and the tests use it without opening a port.
export function createApp() {
  const app = express();
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  return app;
}
