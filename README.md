# horizon-feed-service

Sends new and changed posts to the web and mobile apps live, for Horizon, our university social network.

We build it card by card on [our board](https://github.com/orgs/abderrahmen-org/projects/1).

## Run it

```bash
npm install
npm test
docker run --rm -d -p 6379:6379 redis:7-alpine
JWT_SECRET=dev npm start        # then open http://localhost:3003/health
```

To run all of Horizon together, see [horizon-infra](https://github.com/abderrahmen-org/horizon-infra).

After every merge, CI publishes the Docker image `ghcr.io/abderrahmen-org/horizon-feed-service`, with the tags `latest` and the commit it was built from.

## How it works

An app connects with Socket.IO and its sign-in token. [src/live.js](src/live.js) checks the token, and puts the connection in a room named after the person. Whatever we send to that room reaches all their open tabs, and nobody else.

After every new post, like, comment or share, post-service publishes a message on the Redis channel `post-events`, with the ids of the people who may see it. We pass it on to the rooms of these people. Every copy of this service hears every message, so it doesn't matter which copy someone is connected to.

The events, the token and the settings are agreed in [API.md](https://github.com/abderrahmen-org/horizon-infra/blob/main/docs/API.md).
