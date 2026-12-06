import { defineConfig } from "prisma/config";

// Prisma 7 reads the connection string from here instead of schema.prisma.
// `next dev` loads .env for the app; for the Prisma CLI we load it ourselves.
try {
  process.loadEnvFile?.(".env");
} catch {
  // No .env file: rely on the real environment.
}

const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` (run on install) works without a database; the migrate
  // commands need DATABASE_URL and will say so if it's missing.
  ...(url ? { datasource: { url } } : {}),
});
