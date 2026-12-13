/**
 * Runs once when the Next.js server starts. A missing AUTH_SECRET stops the
 * server here, before any request can be served.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { authSecret } = await import("./lib/env");
    authSecret();
  }
}
