import { toast } from 'sonner';

interface RateLimit {
  count: number;
  resetTime: number;
}

export class RateLimiter {
  private static limits = new Map<string, RateLimit>();

  private static readonly LIMITS = {
    auth: { requests: 5, windowMs: 15 * 60 * 1000 }, // 5 attempts per 15 minutes
    api: { requests: 60, windowMs: 60 * 1000 }, // 60 requests per minute
    upload: { requests: 10, windowMs: 60 * 1000 }, // 10 uploads per minute
    contact: { requests: 3, windowMs: 60 * 1000 }, // 3 contact forms per minute
  };

  static checkLimit(key: string, type: keyof typeof RateLimiter.LIMITS): boolean {
    const limit = this.LIMITS[type];
    const now = Date.now();
    const limitKey = `${type}:${key}`;

    const current = this.limits.get(limitKey);

    if (!current || now > current.resetTime) {
      // Reset or create new limit
      this.limits.set(limitKey, {
        count: 1,
        resetTime: now + limit.windowMs,
      });
      return true;
    }

    if (current.count >= limit.requests) {
      const timeLeft = Math.ceil((current.resetTime - now) / 1000);
      toast.error(`Rate limit exceeded. Try again in ${timeLeft} seconds.`);
      return false;
    }

    // Increment count
    current.count++;
    return true;
  }

  static getRemainingRequests(key: string, type: keyof typeof RateLimiter.LIMITS): number {
    const limit = this.LIMITS[type];
    const limitKey = `${type}:${key}`;
    const current = this.limits.get(limitKey);

    if (!current || Date.now() > current.resetTime) {
      return limit.requests;
    }

    return Math.max(0, limit.requests - current.count);
  }

  static getResetTime(key: string, type: keyof typeof RateLimiter.LIMITS): number {
    const limitKey = `${type}:${key}`;
    const current = this.limits.get(limitKey);

    if (!current || Date.now() > current.resetTime) {
      return 0;
    }

    return current.resetTime;
  }

  static cleanup(): void {
    const now = Date.now();
    for (const [key, limit] of this.limits.entries()) {
      if (now > limit.resetTime) {
        this.limits.delete(key);
      }
    }
  }
}

// Cleanup expired limits every 5 minutes
setInterval(
  () => {
    RateLimiter.cleanup();
  },
  5 * 60 * 1000,
);
