import { defineConfig } from "drizzle-kit";

const localDatabaseUrl = "postgresql://vif:vif@localhost:5432/vif";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
  dbCredentials: { url: process.env.DATABASE_URL ?? localDatabaseUrl },
  strict: true,
  verbose: true,
});
