import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { LoginResponse } from "@study/shared";
import type { Redis } from "ioredis";
import type { Env } from "../env.js";
import { REDIS } from "../redis/redis.module.js";

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FAILURES = 20;
const FAILURE_WINDOW_S = 15 * 60;
const FAILURES_KEY = "auth:failures";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  readonly enabled: boolean;
  private readonly signingKey: Buffer | null;
  private readonly passwordHash: Buffer | null;

  constructor(
    config: ConfigService<Env, true>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    const password = config.get("APP_PASSWORD", { infer: true });
    const secret = config.get("AUTH_SECRET", { infer: true });
    this.enabled = !config.get("AUTH_DISABLED", { infer: true });
    this.signingKey = password && secret ? createHmac("sha256", secret).update(password).digest() : null;
    this.passwordHash = password ? sha256(password) : null;
    if (!this.enabled) this.logger.warn("Login is turned off (AUTH_DISABLED=true). Do not expose this server.");
  }

  async login(password: string): Promise<LoginResponse> {
    if (!this.enabled || !this.signingKey || !this.passwordHash) {
      throw new BadRequestException("Login is turned off on this server");
    }
    const failures = Number((await this.redis.get(FAILURES_KEY)) ?? 0);
    if (failures >= MAX_FAILURES) {
      throw new HttpException("Too many wrong passwords. Try again in 15 minutes.", HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!timingSafeEqual(sha256(password), this.passwordHash)) {
      await this.redis.multi().incr(FAILURES_KEY).expire(FAILURES_KEY, FAILURE_WINDOW_S, "NX").exec();
      this.logger.warn({ msg: "failed login", failures: failures + 1 });
      throw new UnauthorizedException("Wrong password");
    }
    await this.redis.del(FAILURES_KEY);
    const expiresAt = Date.now() + TOKEN_TTL_MS;
    return { token: this.sign(this.signingKey, expiresAt), expiresAt: new Date(expiresAt).toISOString() };
  }

  verify(token: string | undefined): boolean {
    if (!this.enabled) return true;
    if (!token || !this.signingKey) return false;
    const [version, expires, signature] = token.split(".");
    if (version !== "v1" || !expires || !signature) return false;
    const expected = this.signature(this.signingKey, `v1.${expires}`);
    const given = Buffer.from(signature, "base64url");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
    return Number(expires) > Date.now();
  }

  private sign(key: Buffer, expiresAt: number): string {
    const payload = `v1.${expiresAt}`;
    return `${payload}.${this.signature(key, payload).toString("base64url")}`;
  }

  private signature(key: Buffer, payload: string): Buffer {
    return createHmac("sha256", key).update(payload).digest();
  }
}
