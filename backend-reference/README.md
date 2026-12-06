# Deferred Phase 1 backend reference

GitHub Pages is static hosting. The old server route handlers, server game
history page, Prisma schema/migration/config and database helpers have been
preserved here for a later backend-capable deployment. They are intentionally
excluded from the active source build and the exported website. The original
package.json and lockfile are reference snapshots (`.original`). This folder
is not a runnable backend by itself.

When moving to a Node-capable host, review and restore the relevant API handlers,
Prisma dependencies, config, migrations and database/guest helpers; replace the
local storage adapter with authenticated, server-side storage (or implement
an explicit one-time local PGN import). Do not silently upload users' saved
local games. Change Next config away from static export if using route handlers.
Accounts, ratings, and multiplayer remain later phases and are not implemented.

## Phase 2 puzzle reference

`prisma/schema.prisma.phase2` is the combined schema from the supplied earlier
project archive. `prisma/migrations/0002_puzzles/migration.sql` provides the
puzzle, rating, attempt, daily and sprint tables. These are not active in the
static site. After restoring and reviewing the backend, apply the migration,
run the full static importer and `npm run puzzles:sql` from the project root.
Then use `psql` with your own database connection to load `data/puzzles.sql`.
The upsert is transactional; it does not remove previously stored puzzles or
users' history. No PostgreSQL execution was possible in this environment.
