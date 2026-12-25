# horizon-feed-service

Sends new and changed posts to the web and mobile apps live, for Horizon, our university social network.

This is the starting point: the service runs and answers `/health`. We build the rest card by card on [our board](https://github.com/orgs/abderrahmen-org/projects/1).

## Run it

```bash
npm install
npm test
npm start        # then open http://localhost:3003/health
```

To run all of Horizon together, see [horizon-infra](https://github.com/abderrahmen-org/horizon-infra).

## What it has to do

The requests, the answers and the settings are agreed in [API.md](https://github.com/abderrahmen-org/horizon-infra/blob/main/docs/API.md).
