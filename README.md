# Kvantum Test Backend

NestJS backend for a Telegram Mini App with JWT authentication, mortgage calculation engine, and async job processing.

## Tech Stack

- **Runtime:** NestJS 11 / TypeScript / Express
- **Database:** MySQL 8 + Drizzle ORM
- **Cache:** Redis via `cache-manager-redis-store`
- **Queue:** Bull (Redis-backed) for async mortgage calculations
- **Auth:** Telegram `initData` HMAC validation (`@tma.js/init-data-node`) + JWT (access + refresh tokens with rotation)
- **Validation:** `class-validator` + Joi (env config)
- **Testing:** Jest, Supertest, Testcontainers (real MySQL + Redis, no mocks)

## Project Structure

```
src/
├── main.ts                          # Bootstrap (port 5094, global prefix /api)
├── database/
│   ├── database.module.ts           # Global Drizzle + mysql2 pool provider
│   ├── schema.ts                    # Aggregated schema exports
│   └── constants.ts                 # DB/pagination constants
└── app/
    ├── app.module.ts                # Root module (config, Bull, cache)
    └── modules/
        ├── auth/                    # Telegram login, JWT, refresh token rotation
        │   ├── auth.controller.ts
        │   ├── auth.service.ts
        │   ├── auth.module.ts
        │   ├── guards/              # JwtAuthGuard
        │   ├── strategies/          # Passport JWT strategy
        │   ├── dto/                 # TelegramLoginDto
        │   ├── schemas/             # RefreshTokens table
        │   └── tests/
        ├── user/                    # User profiles
        │   ├── users.controller.ts
        │   ├── users.service.ts
        │   ├── users.module.ts
        │   ├── schemas/             # Users table
        │   └── tests/
        └── mortgage/                # Mortgage calculator
            ├── mortgage.controller.ts
            ├── mortgage.service.ts
            ├── mortgage.processor.ts  # Bull queue processor
            ├── mortgage.module.ts
            ├── mortgage.util.ts
            ├── domain/              # Calculator logic + types
            ├── dto/                 # CreateMortgageProfileDto
            ├── schemas/             # MortgageProfiles, MortgageCalculations
            ├── types/
            └── tests/
tests/
├── test-setup.ts                    # Shared helpers (Testcontainers, initData builder)
├── app.e2e-spec.ts                  # E2E tests (28 tests)
└── jest-e2e.json
database/
└── migrations/                      # Drizzle Kit SQL migrations
local-env/
└── docker-compose.yaml              # MySQL + Redis for local development
postman/
└── kvantum-backend.postman_collection.json
```

## Prerequisites

- Node.js >= 18
- Docker & Docker Compose

## Local Environment

MySQL and Redis are managed via Docker Compose in the `local-env/` directory:

```bash
# Start MySQL 8.4 and Redis 8
docker compose -f local-env/docker-compose.yaml up -d

# Check containers are running
docker compose -f local-env/docker-compose.yaml ps

# Stop
docker compose -f local-env/docker-compose.yaml down

# Stop and remove volumes (full reset)
docker compose -f local-env/docker-compose.yaml down -v
```

This starts:

| Service   | Container       | Port   | Credentials                                      |
| --------- | --------------- | ------ | ------------------------------------------------ |
| MySQL 8.4 | `kvantum-mysql` | `3306` | user: `user`, password: `user`, database: `demo` |
| Redis 8   | `kvantum-redis` | `6379` | —                                                |

Data is persisted in Docker volumes (`mysql_data`, `redis_data`) across restarts.

## Setup

```bash
# Install dependencies
npm install

# Copy env file and fill in your values
cp .env.example .env
```

The default `.env.example` values match the `local-env` docker-compose credentials, so no changes are needed for local development.

### Environment Variables

| Variable             | Description                                  |
| -------------------- | -------------------------------------------- |
| `HOST`               | MySQL host                                   |
| `PORT`               | MySQL port                                   |
| `USERNAME`           | MySQL user                                   |
| `PASSWORD`           | MySQL password                               |
| `DATABASE`           | MySQL database name                          |
| `REDIS_HOST`         | Redis host                                   |
| `REDIS_PORT`         | Redis port                                   |
| `JWT_SECRET`         | Secret for signing access tokens             |
| `JWT_REFRESH_SECRET` | Secret for signing refresh tokens            |
| `JWT_ACCESS_EXPIRY`  | Access token lifetime (e.g. `15m`, `1h`)     |
| `JWT_REFRESH_EXPIRY` | Refresh token lifetime (e.g. `7d`, `30d`)    |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token for `initData` validation |

## Database

```bash
# Generate a new migration after schema changes
npm run db:generate

# Apply migrations
npm run db:migrate
```

### Schema

| Table                  | PK              | Description                              |
| ---------------------- | --------------- | ---------------------------------------- |
| `Users`                | `tgId` (bigint) | Telegram user profiles                   |
| `RefreshTokens`        | `id` (serial)   | Hashed refresh tokens, FK -> Users       |
| `MortgageProfiles`     | `id` (serial)   | Mortgage input parameters, FK -> Users   |
| `MortgageCalculations` | `id` (serial)   | Computed results, FK -> MortgageProfiles |

## Running

```bash
# Development (watch mode)
npm run dev

# Debug mode
npm run debug

# Production
npm run build
npm run prod
```

The server starts on **http://localhost:5094** with the global prefix `/api`.

## API Endpoints

All routes are prefixed with `/api`.

### Auth

| Method | Path                 | Auth       | Description                                |
| ------ | -------------------- | ---------- | ------------------------------------------ |
| `POST` | `/api/auth/telegram` | —          | Login with Telegram `initData`             |
| `POST` | `/api/auth/refresh`  | Cookie     | Rotate refresh token, get new access token |
| `POST` | `/api/auth/logout`   | Bearer JWT | Invalidate refresh token, clear cookie     |

### Users

| Method | Path            | Auth       | Description              |
| ------ | --------------- | ---------- | ------------------------ |
| `GET`  | `/api/users/me` | Bearer JWT | Get current user profile |

### Mortgage Profiles

| Method | Path                         | Auth       | Description                              |
| ------ | ---------------------------- | ---------- | ---------------------------------------- |
| `POST` | `/api/mortgage-profiles`     | Bearer JWT | Create profile, start async calculation  |
| `GET`  | `/api/mortgage-profiles/:id` | Bearer JWT | Get result (200) or pending status (202) |

### Mortgage Calculation Flow

1. **POST** `/api/mortgage-profiles` — creates the profile and enqueues a Bull job (or serves from Redis cache if identical params were calculated before)
2. **GET** `/api/mortgage-profiles/:id` — poll until `200`:
   - `202` — calculation pending
   - `200` — calculation complete, returns monthly payment, total, overpayment, tax deduction, recommended income, and full payment schedule
   - `409` — duplicate profile with identical parameters

### Property Types

```
apartment_in_new_building
apartment_in_secondary_building
house
house_with_land_plot
land_plot
other
```

## Testing

Tests use **Testcontainers** to spin up real MySQL and Redis instances — no mocks for infrastructure.

```bash
# Unit + integration tests
npm test

# E2E tests (requires Docker)
npm run test:e2e
```

### Test Architecture

- **Auth integration tests** (`src/app/modules/auth/tests/auth.service.spec.ts`) — 17 tests, real MySQL + HMAC-signed `initData`
- **E2E tests** (`tests/app.e2e-spec.ts`) — 28 tests, real MySQL + Redis + Bull queue
- **Shared helpers** (`tests/test-setup.ts`) — Testcontainers lifecycle, `buildInitData()`, `pollForCompletion()`

## Linting & Formatting

```bash
# Lint and auto-fix
npm run lint

# Format with Prettier
npm run format
```
