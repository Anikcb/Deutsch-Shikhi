# Deutsch-Shikhi web

Nx workspace with the Angular apps.

| Project | Path | Notes |
| --- | --- | --- |
| `learner` | `apps/learner` | Learner app with SSR, port 4200 |
| `admin` | `apps/admin` | Admin and teacher app, port 4300 |
| `shared-ui` | `libs/shared/ui` | Shared presentational components |
| `shared-api` | `libs/shared/api` | API clients and models |

`npm run start:learner` / `npm run start:admin` start a dev server; `/api` is
proxied to the gateway (`http://localhost:5100` unless Aspire provides another address).
