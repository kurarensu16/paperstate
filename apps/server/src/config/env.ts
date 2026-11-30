import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");

dotenv.config({ path: path.join(REPO_ROOT, ".env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  APP_DATA_DIR: z.string().default(path.join(REPO_ROOT, "app-data")),
  WEB_DIST_DIR: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  DATABASE_AUTH_TOKEN: z.string().optional(),
  AUTH_SECRET: z
    .string()
    .min(16)
    .default("paperstate-local-dev-secret-change-in-production"),
  STORAGE_DRIVER: z.enum(["local"]).default("local"),
  OCR_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  OCR_LANGUAGES: z.string().default("eng"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().min(1).max(1024).default(100),
});

const parsed = envSchema.parse(process.env);
const resolvedDataDir = path.isAbsolute(parsed.APP_DATA_DIR)
  ? parsed.APP_DATA_DIR
  : path.resolve(REPO_ROOT, parsed.APP_DATA_DIR);

const defaultDbFile = path.join(resolvedDataDir, "db", "paperstate.sqlite");
const databaseUrl =
  parsed.DATABASE_URL ?? `file:${defaultDbFile.replace(/\\/g, "/")}`;

export const env = {
  ...parsed,
  REPO_ROOT,
  APP_DATA_DIR: resolvedDataDir,
  DATABASE_URL: databaseUrl,
  WEB_DIST_DIR: parsed.WEB_DIST_DIR
    ? path.resolve(parsed.WEB_DIST_DIR)
    : path.join(REPO_ROOT, "apps", "web", "dist"),
  LOCAL_DESKTOP_MODE: process.env.PAPERSTATE_LOCAL_DESKTOP === "1",
};
