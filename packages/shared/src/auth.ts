import { z } from "zod";

export const LoginRequest = z.object({
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const LoginResponse = z.object({
  token: z.string(),
  expiresAt: z.string(),
});
export type LoginResponse = z.infer<typeof LoginResponse>;

export const SessionResponse = z.object({
  authRequired: z.boolean(),
});
export type SessionResponse = z.infer<typeof SessionResponse>;
