import { CanActivate, ExecutionContext, HttpException, Inject, Injectable, Optional, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';

/** ACC-07 review: a small in-memory fixed-window limiter for the auth routes (forgotten password, login, register). */
export interface AuthRateLimitConfig {
  /** Requests allowed per IP and route inside one window. */
  limit: number;
  windowMs: number;
}

/** DI token so tests can provide small values. */
export const AUTH_RATE_LIMIT_CONFIG = Symbol('AUTH_RATE_LIMIT_CONFIG');
export const DEFAULT_AUTH_RATE_LIMIT: AuthRateLimitConfig = { limit: 10, windowMs: 15 * 60_000 };

/** Safety net: even if every key is still live, the map never holds more than this many entries. */
const MAX_ENTRIES = 50_000;
const PURGE_INTERVAL_MS = 60_000;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Fixed window per key (route + IP). Per instance and in memory: it resets on restart and is not shared between
 * several server instances. Expired keys are purged at most once a minute, and the map is capped.
 */
@Injectable()
export class AuthRateLimiter {
  private readonly config: AuthRateLimitConfig;
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  private nextPurgeAt = 0;

  constructor(@Optional() @Inject(AUTH_RATE_LIMIT_CONFIG) config?: AuthRateLimitConfig) {
    this.config = config ?? DEFAULT_AUTH_RATE_LIMIT;
  }

  /** Counts one request. `limit` overrides the configured limit for this route; `now` is injectable for tests. */
  hit(route: string, ip: string, now = Date.now(), limit = this.config.limit): RateLimitResult {
    this.purge(now);
    const key = `${route}|${ip}`;
    let entry = this.windows.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + this.config.windowMs };
      this.windows.set(key, entry);
    }
    entry.count += 1;
    return {
      allowed: entry.count <= limit,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  /** Number of tracked keys (tests). */
  get size(): number {
    return this.windows.size;
  }

  private purge(now: number): void {
    if (now < this.nextPurgeAt && this.windows.size < MAX_ENTRIES) return;
    this.nextPurgeAt = now + PURGE_INTERVAL_MS;
    for (const [key, entry] of this.windows) {
      if (entry.resetAt <= now) this.windows.delete(key);
    }
    // Still too many live keys: drop the oldest ones (Map keeps insertion order).
    for (const key of this.windows.keys()) {
      if (this.windows.size < MAX_ENTRIES) break;
      this.windows.delete(key);
    }
  }
}

const RATE_LIMIT_ROUTE = 'authRateLimitRoute';
/** Marks a handler with its own counter name, so the routes never share a count. */
export const AuthRateLimited = (route: string) => SetMetadata(RATE_LIMIT_ROUTE, route);

/**
 * m9 (full develop test): login and register are limited per IP too, on top of the per-account lockout. Their limits
 * are higher than the password-reset ones because several people may share one address (a campus or office network):
 * enough for real use, but a script trying many accounts, or creating many accounts (each sends an email), is stopped.
 * Set with AUTH_LOGIN_RATE_LIMIT and AUTH_REGISTER_RATE_LIMIT; a route not listed uses AuthRateLimitConfig.limit.
 */
export const AUTH_ROUTE_LIMITS = Symbol('AUTH_ROUTE_LIMITS');
export type AuthRouteLimits = Partial<Record<string, number>>;
export const DEFAULT_LOGIN_RATE_LIMIT = 30;
export const DEFAULT_REGISTER_RATE_LIMIT = 10;

/** A whole number of at least 1, or the fallback when unset or not valid. */
function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : fallback;
}

/** The login and register limits from the environment (ConfigModule has already loaded backend/.env into it). */
export function authRouteLimitsFromEnv(env: NodeJS.ProcessEnv = process.env): AuthRouteLimits {
  return {
    login: positiveInt(env.AUTH_LOGIN_RATE_LIMIT, DEFAULT_LOGIN_RATE_LIMIT),
    register: positiveInt(env.AUTH_REGISTER_RATE_LIMIT, DEFAULT_REGISTER_RATE_LIMIT),
  };
}

/**
 * Runs before the body is validated and before any lookup, so a 429 depends only on the IP and reveals nothing about
 * an email. The IP is `req.ip` (behind a proxy the app must have Express `trust proxy` configured for it to be the client).
 */
@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(
    private readonly limiter: AuthRateLimiter,
    private readonly reflector: Reflector,
    @Optional() @Inject(AUTH_ROUTE_LIMITS) private readonly routeLimits?: AuthRouteLimits,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const route = this.reflector.get<string | undefined>(RATE_LIMIT_ROUTE, context.getHandler());
    if (!route) return true;
    const http = context.switchToHttp();
    const result = this.limiter.hit(route, http.getRequest<Request>().ip ?? 'unknown', Date.now(), this.routeLimits?.[route]);
    if (result.allowed) return true;
    http.getResponse<Response>().setHeader('Retry-After', String(result.retryAfterSeconds));
    throw new HttpException({ message: 'Too many requests. Try again later.' }, 429);
  }
}
