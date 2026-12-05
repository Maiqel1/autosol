import { z } from "zod";

const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const flag = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

export const Env = z
  .object({
    NODE_ENV: optional,
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    S3_ENDPOINT: z.url(),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY: z.string().min(1),
    S3_SECRET_KEY: z.string().min(1),
    S3_REGION: z.string().min(1),
    S3_PATH_STYLE: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
    ANTHROPIC_API_KEY: optional,
    ANTHROPIC_MODEL: z.string().min(1),
    ANTHROPIC_OCR_MODEL: z.string().min(1).default("claude-haiku-5-5"),
    WALTER_API_KEY: optional,
    WALTER_BASE_URL: z.url().default("https://developer-portal.walterwrites.ai"),
    HUMANIZER_PROVIDER: z.enum(["walter", "manual"]).default("walter"),
    KB_MAX_TOKENS: z.coerce.number().int().positive().default(150_000),
    PORT: z.coerce.number().int().positive().optional(),
    API_PORT: z.coerce.number().int().positive().default(4000),
    WEB_URL: z
      .string()
      .min(1)
      .transform((v) => v.split(",").map((s) => s.trim().replace(/\/+$/, "")))
      .pipe(z.array(z.url()).min(1)),
    LOG_FORMAT: z.enum(["pretty", "json"]).default("pretty"),
    APP_PASSWORD: optional,
    AUTH_SECRET: optional,
    AUTH_DISABLED: flag,
  })
  .superRefine((env, ctx) => {
    if (env.AUTH_DISABLED) {
      if (env.NODE_ENV === "production") {
        ctx.addIssue({ code: "custom", path: ["AUTH_DISABLED"], message: "AUTH_DISABLED cannot be used in production" });
      }
      return;
    }
    if (!env.APP_PASSWORD || env.APP_PASSWORD.length < 8) {
      ctx.addIssue({
        code: "custom",
        path: ["APP_PASSWORD"],
        message: "Set APP_PASSWORD (8+ characters), or AUTH_DISABLED=true for local use",
      });
    }
    if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) {
      ctx.addIssue({ code: "custom", path: ["AUTH_SECRET"], message: "Set AUTH_SECRET to a random string of 32+ characters" });
    }
  });

export type Env = z.infer<typeof Env>;
