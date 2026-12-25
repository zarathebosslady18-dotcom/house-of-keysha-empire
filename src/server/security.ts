import type { NextFunction, Request, Response } from 'express';
import type { ServerEnvironment } from './firebaseConfig.ts';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    maxRequests,
    message = 'Too many requests. Please wait a moment and try again.',
    keyGenerator = getClientIp,
  } = options;

  const buckets = new Map<string, BucketEntry>();
  let lastPrune = Date.now();

  const prune = (now: number) => {
    if (now - lastPrune < windowMs) return;
    lastPrune = now;
    for (const [k, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(k);
      }
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    prune(now);

    const key = keyGenerator(req);
    let entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, maxRequests - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (entry.count > maxRequests) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({ error: message });
      return;
    }

    next();
  };
}

export class DailyQuotaGuard {
  private dayKey: string;
  private globalCount = 0;
  private perIpCounts = new Map<string, number>();
  private readonly globalDailyCap: number;
  private readonly perIpDailyCap: number;

  constructor(params: { globalDailyCap: number; perIpDailyCap: number }) {
    this.globalDailyCap = params.globalDailyCap;
    this.perIpDailyCap = params.perIpDailyCap;
    this.dayKey = this.currentDay();
  }

  private currentDay(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private rolloverIfNeeded(): void {
    const today = this.currentDay();
    if (today !== this.dayKey) {
      this.dayKey = today;
      this.globalCount = 0;
      this.perIpCounts.clear();
    }
  }

  consume(ip: string): { allowed: boolean; reason?: string } {
    this.rolloverIfNeeded();
    if (this.globalCount >= this.globalDailyCap) {
      return {
        allowed: false,
        reason: 'Concierge AI daily capacity has been reached. Please use the booking calendar or WhatsApp directly.',
      };
    }
    const ipCount = this.perIpCounts.get(ip) ?? 0;
    if (ipCount >= this.perIpDailyCap) {
      return {
        allowed: false,
        reason: 'Daily concierge message limit reached for your session. Please continue via the booking calendar.',
      };
    }
    this.globalCount += 1;
    this.perIpCounts.set(ip, ipCount + 1);
    return { allowed: true };
  }
}

export function createSecurityHeadersMiddleware(appEnv: ServerEnvironment) {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    // Allow Firebase Google Sign-In popup communication while isolating cross-origin openers
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    if (appEnv === 'staging') {
      res.setHeader('X-App-Environment', 'staging');
    }

    if (appEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    if (req.path.startsWith('/api/') || req.path === '/health') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
    }

    next();
  };
}
