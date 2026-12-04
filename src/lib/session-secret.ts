const MIN_SECRET_LENGTH = 16;
const FORBIDDEN_SECRETS = new Set(["dev-insecure-secret-change-me"]);

/**
 * Resolve the HMAC key used to sign session cookies.
 *
 * There is deliberately no fallback: an unset or weak key must fail closed
 * instead of allowing a token to be forged with a value known from source.
 */
export function resolveSessionSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.SESSION_SECRET || env.NEXTAUTH_SECRET;
  const secret = typeof configured === "string" ? configured.trim() : "";

  if (!secret) {
    throw new Error(
      "SESSION_SECRET (or NEXTAUTH_SECRET) is required. Set a strong random value before starting the app.",
    );
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
  }
  if (FORBIDDEN_SECRETS.has(secret)) {
    throw new Error("SESSION_SECRET is using a known insecure value. Choose a different secret.");
  }
  return secret;
}
