# FlyRank Assignment A4 — Authentication, Protected Routes, and Tasks

A Node.js and Express API demonstrating Supabase email/password authentication, bearer-token protected endpoints, PostgreSQL-backed task CRUD, and access-token revocation records.

## Technology and architecture

- Node.js 22, Express 5, and the Supabase JavaScript SDK
- Supabase Auth for signup, password login, and user/token validation
- PostgreSQL accessed with `pg` for tasks and hashed revocation identifiers
- Swagger UI through `swagger-ui-express`
- Docker Compose for the API and PostgreSQL services

The API starts after initializing PostgreSQL tables. Supabase handles authentication; the Express middleware validates protected-route tokens with Supabase and checks token hashes in PostgreSQL. Tasks are stored in PostgreSQL. The database volume in Compose preserves its data across container recreation.

## Prerequisites

- Node.js 22 and npm for a local run
- A Supabase project with Auth enabled and its project URL and key
- PostgreSQL locally, or Docker Desktop with Docker Compose

## Setup

Copy `.env.example` to `.env` and replace placeholder values with your local PostgreSQL and Supabase project settings. Do not commit `.env`.

```powershell
Copy-Item .env.example .env
```

The variables are:

| Variable | Purpose |
| --- | --- |
| `POSTGRES_USER` | PostgreSQL username (Compose) |
| `POSTGRES_PASSWORD` | PostgreSQL password (Compose) |
| `POSTGRES_DB` | PostgreSQL database name (Compose) |
| `DATABASE_URL` | Connection string used by the application when run locally |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_KEY` | Supabase project API key used by this server |
| `PORT` | API listening port (defaults to 3000) |

Install dependencies and run locally:

```sh
npm install
npm start
```

For a local process, set `DATABASE_URL` to the reachable PostgreSQL address (the example uses `localhost:5431` for the Compose-published DB port). Configure `SUPABASE_URL` and `SUPABASE_KEY` in `.env` as well.

Run with Docker Compose:

```sh
docker compose up --build -d
docker compose logs -f api
```

Compose builds the API image, starts PostgreSQL, waits for its health check, and connects the API to the `db` service. Stop services with `docker compose down`. The named `taskdata` volume is retained. Do not use `docker compose down -v` unless you intend to remove persisted database data.

## API

Base URL: `http://localhost:3000`. JSON request bodies use `Content-Type: application/json`. Protected endpoints require `Authorization: Bearer <access_token>`.

| Method | Endpoint | Access | Success |
| --- | --- | --- | --- |
| POST | `/auth/signup` | Public | 201 |
| POST | `/auth/login` | Public | 200 |
| POST | `/auth/logout` | Protected | 204 |
| GET | `/public/info` | Public | 200 |
| GET | `/protected/profile` | Protected | 200 |
| GET | `/protected/dashboard` | Protected | 200 |
| GET | `/tasks` | Public | 200 |
| POST | `/tasks` | Public | 201 |
| GET | `/tasks/{id}` | Public | 200 |
| PUT | `/tasks/{id}` | Public | 200 |
| DELETE | `/tasks/{id}` | Public | 204 |

### Authentication endpoints

`POST /auth/signup` creates a Supabase Auth user.

```json
{ "email": "person@example.com", "password": "your-password" }
```

Success returns `201` with `{ "user": ... }`. Missing email/password or Supabase signup errors return `400`; unexpected server errors return `500`. Depending on the Supabase email-confirmation configuration, signup may not immediately create a session.

`POST /auth/login` signs in with Supabase email/password.

```json
{ "email": "person@example.com", "password": "your-password" }
```

Success returns `200` with `access_token` and `refresh_token`. Missing fields return `400`; rejected credentials return `401`; unexpected server errors return `500`.

`POST /auth/logout` requires a valid bearer access token. It validates the token through Supabase, requests local-scope Supabase session revocation, and records a SHA-256 token hash in PostgreSQL. It returns `204` after success. Invalid/missing tokens return `401`; Supabase revocation errors return `502`; persistent storage failures return `503`. Do not send the refresh token as the bearer token.

The current implementation checks for an already completed revocation before attempting Supabase revocation. However, it validates the supplied token with Supabase first. Since Supabase may reject a token after the initial revocation, repeat logout can return `401` rather than always returning `204`.

### Public and protected routes

- `GET /public/info` returns a public welcome message (`200`).
- `GET /protected/profile` returns the authenticated user’s `id`, `email`, and `created_at` (`200`).
- `GET /protected/dashboard` returns a dashboard welcome message (`200`).
- Protected routes return `401` for missing, invalid, expired, or revoked tokens.

Example protected request:

```sh
curl http://localhost:3000/protected/profile \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

Example response:

```json
{
  "user": {
    "id": "supabase-user-id",
    "email": "person@example.com",
    "created_at": "timestamp"
  }
}
```

### Task CRUD

- `GET /tasks` returns all task rows (`200`, JSON array).
- `POST /tasks` requires `{ "title": "..." }`, inserts with `done: false`, and returns the inserted row (`201`). Empty body, absent title, or blank title returns `400`; database errors return `500`.
- `GET /tasks/{id}` returns matching task rows (`200`); no match returns `404`; database errors return `500`.
- `PUT /tasks/{id}` accepts `title` and/or `done`, preserving whichever field was omitted. Returns the updated row (`200`), `400` for empty/invalid body conditions, `404` if missing, and `500` for database errors.
- `DELETE /tasks/{id}` returns `204` on deletion, `404` if no task matched, and `500` on a database error.

Example create request:

```sh
curl -X POST http://localhost:3000/tasks \
  -H 'Content-Type: application/json' \
  -d '{"title":"Review the assignment"}'
```

Task rows have `id`, `title`, and `done` fields. The database initializer creates the table and inserts three sample tasks only when the task table is empty.

## Authentication and revocation notes

Login obtains tokens from Supabase. Protected middleware calls Supabase `auth.getUser(token)` to validate the access token; it does not trust a client-supplied user ID. It also checks the SHA-256 token hash against PostgreSQL. Raw access tokens are not stored in the revocation table. Records expire at the token’s expiration time and PostgreSQL is persistent under the Compose volume.

Logout calls the installed SDK’s `supabase.auth.admin.signOut(token, "local")` with the caller’s JWT. The SDK sends that JWT to Supabase Auth’s logout endpoint with local scope. The database hash check provides API-side rejection of tokens marked revoked. There are limitations in the current implementation: concurrent logout requests can race around the pending record, database failures can leave pending entries, and repeated logout may be rejected by Supabase before the local record is checked. Other services that do not check this database do not consult this API’s revocation table. Treat this implementation as an assignment/demo and review these behaviors before relying on it in production.

## Swagger UI

Open `http://localhost:3000/docs`. Use **Authorize** and enter the access token (without manually adding `Bearer` if Swagger UI applies the scheme prefix). The OpenAPI document marks the protected profile, dashboard, and logout routes with Bearer authentication.

No screenshot is included because none is available in the repository.

## Tests

At the time this README was prepared, `npm test` is still a placeholder that exits with an error and there are no test files in the repository. No automated test coverage is currently available.
