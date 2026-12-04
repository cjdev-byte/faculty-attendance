const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_TRACKED_AGE_MS = 60 * 60 * 1000;

type AttemptBucket = {
  count: number;
  firstAt: number;
  lockedUntil: number;
};

type LoginSecurityOptions = {
  maxAttempts: number;
  windowMs: number;
  lockoutMs: number;
};

// In-process state is sufficient for the self-hosted single-node deployment.
// It is deliberately not persisted: lockouts expire with the configured window
// and a restart never leaves an account locked indefinitely.
const buckets = new Map<string, AttemptBucket>();

export class LoginThrottledError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterMs: number) {
    super("Too many failed sign-in attempts.");
    this.name = "LoginThrottledError";
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  }

  get publicMessage(): string {
    if (this.retryAfterSeconds < 60) {
      return `Too many failed sign-in attempts. Try again in ${this.retryAfterSeconds} second${
        this.retryAfterSeconds === 1 ? "" : "s"
      }.`;
    }
    const minutes = Math.ceil(this.retryAfterSeconds / 60);
    return `Too many failed sign-in attempts. Try again in ${minutes} minute${
      minutes === 1 ? "" : "s"
    }.`;
  }
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function resolveLoginSecurityOptions(
  env: Record<string, string | undefined> = process.env,
): LoginSecurityOptions {
  return {
    maxAttempts: positiveInt(env.LOGIN_MAX_ATTEMPTS, DEFAULT_MAX_ATTEMPTS),
    windowMs: positiveInt(env.LOGIN_WINDOW_MS, DEFAULT_WINDOW_MS),
    lockoutMs: positiveInt(env.LOGIN_LOCKOUT_MS, DEFAULT_LOCKOUT_MS),
  };
}

export function loginAttemptKeys(username: string, ip: string): string[] {
  return [`user:${username.trim().toLowerCase()}`, `ip:${ip.trim() || "unknown"}`];
}

function pruneBuckets(now: number): void {
  for (const [key, bucket] of buckets) {
    if (now >= bucket.lockedUntil && now - bucket.firstAt >= MAX_TRACKED_AGE_MS) {
      buckets.delete(key);
    }
  }
}

export function assertLoginAllowed(
  keys: string[],
  now: number = Date.now(),
  options: LoginSecurityOptions = resolveLoginSecurityOptions(),
): void {
  pruneBuckets(now);
  for (const key of keys) {
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (now - bucket.firstAt >= options.windowMs && now >= bucket.lockedUntil) {
      buckets.delete(key);
      continue;
    }
    if (bucket.lockedUntil > now) {
      throw new LoginThrottledError(bucket.lockedUntil - now);
    }
  }
}

export function recordFailedLogin(
  keys: string[],
  now: number = Date.now(),
  options: LoginSecurityOptions = resolveLoginSecurityOptions(),
): void {
  pruneBuckets(now);
  for (const key of keys) {
    const bucket = buckets.get(key);
    if (!bucket || now - bucket.firstAt >= options.windowMs) {
      buckets.set(key, { count: 1, firstAt: now, lockedUntil: 0 });
      continue;
    }
    bucket.count += 1;
    if (bucket.count >= options.maxAttempts) {
      bucket.lockedUntil = now + options.lockoutMs;
    }
  }
}

export function clearLoginFailures(keys: string[]): void {
  for (const key of keys) buckets.delete(key);
}

/** Exposed only so tests can isolate in-process state. */
export function resetLoginFailures(): void {
  buckets.clear();
}
