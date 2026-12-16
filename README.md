# Deutsch-Shikhi · ডয়েচ শিখি

A platform for Bengali speakers to learn German from A1 to C2 and prepare for
Goethe, telc and ÖSD exams. Every level has four sections: Vocabulary, Grammar,
Tutorial and Test, with explanations in Bengali and English.

## Architecture

- **Backend:** .NET 10 microservices orchestrated with .NET Aspire
  - `Identity` · `Content` · `Assessment` · `Learning` · `Media` · `Notification`
  - Each service owns its PostgreSQL database; services exchange events over RabbitMQ
    using [Wolverine](https://wolverinefx.net) with a durable outbox and inbox
  - A YARP **gateway** is the only entry point; it routes `/api/{service}/…`
- **Frontend:** Angular in an Nx workspace (`web/`)
  - `learner` app (SSR) and `admin` app
  - shared libraries: `@deutsch-shikhi/shared/ui`, `@deutsch-shikhi/shared/api`
- **Infrastructure (local, via Aspire):** PostgreSQL, Redis, RabbitMQ, Azurite (Azure Blob emulator)

```
src/
  aspire/            AppHost (starts everything) + ServiceDefaults (telemetry, health, resilience)
  gateway/           YARP reverse proxy, CORS, rate limiting
  building-blocks/   Common (API conventions) + Contracts (integration events)
  services/<Name>/   DeutschShikhi.<Name>.Api + DeutschShikhi.<Name>.Tests
web/                 Nx workspace: apps/learner, apps/admin, libs/shared/*
content-samples/     A1/A2 vocabulary + JSON schema; the Content service imports it
tools/vocab-scraper/ builds the vocabulary from our word lists and Wiktionary
```

## Prerequisites

- .NET SDK 10 (see `global.json`)
- Node.js 22
- A Docker-compatible container runtime (OrbStack or Docker Desktop), running

## Run everything

```bash
cd web && npm install && cd ..
dotnet run --project src/aspire/DeutschShikhi.AppHost
```

The Aspire dashboard link is printed in the console. It shows every service,
container, log and trace. The apps run on:

- Learner app: http://localhost:4200
- Admin app: http://localhost:4300

Both home pages show a **System status** card that calls every service
through the gateway.

In Development the Content service imports `content-samples/vocabulary` on startup
(words keep their ids across imports). The learner app reads vocabulary from
`/api/content/levels/{level}/vocabulary`; when it runs without the backend it
falls back to the bundled copy in `web/apps/learner/public/data/vocabulary`.

Review progress works without an account (stored in the browser). Signed-in learners'
progress is saved by the Learning service and merged with the device's on sign-in;
`/dashboard` shows words due, reviews per day, the streak and progress per level.
Services other than Identity validate access tokens with `AddIdentityAuthentication()`
(from `DeutschShikhi.Common`), which reads Identity's
`/api/identity/.well-known/openid-configuration` through service discovery.

## Test

```bash
dotnet test DeutschShikhi.slnx
```

The service tests start PostgreSQL and Redis containers, so the container runtime
must be running.

```bash
cd web && npx nx run-many -t lint test build
```

End-to-end tests drive the learner app in a real browser (desktop and phone sizes).
They start the dev server themselves with the backend switched off, so the app runs on
its bundled words and lessons and no containers are needed:

```bash
cd web && npx playwright install chromium   # once
cd web && npm run e2e
```

Set `BASE_URL` to test an app that is already running (e.g. under Aspire) instead.

## Conventions

- Service endpoints live under `/api/{service}/…`; `GET /api/{service}/info` reports name and version
- Package versions are managed centrally in `Directory.Packages.props`
- Integration events derive from `IntegrationEvent` in `DeutschShikhi.Contracts` and are named in the past tense;
  each event has its own fan-out exchange (`Exchanges` in Contracts) and every consumer binds its own queue
