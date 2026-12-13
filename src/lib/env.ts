/**
 * Values the app cannot start without.
 *
 * There is no fallback secret on purpose: a missing or short AUTH_SECRET stops
 * the app instead of quietly signing session cookies with a known value.
 */

const MIN_SECRET_LENGTH = 32;

export function authSecret(): string {
  const value = process.env.AUTH_SECRET?.trim();
  if (!value) {
    throw new Error(
      "AUTH_SECRET is not set. Copy .env.example to .env and set a random value of 32 or more characters.",
    );
  }
  if (value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `AUTH_SECRET is too short (${value.length} characters). Use 32 or more characters.`,
    );
  }
  return value;
}

/** Read a shared secret of another name, for future keys (for example a mail sender). */
export function requiredSecret(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set. Add it to .env (see .env.example).`);
  }
  return value;
}
