// The desktop main process owns the token and replaces it before it expires. Every request needs
// it, so it is kept briefly here instead of crossing to the main process each time.
const KEEP_MS = 30_000;
let kept: { token: string; until: number } | null = null;

export async function readDesktopPrimaryBearerToken(): Promise<string | null> {
  const bridge = typeof window === "undefined" ? undefined : window.desktopBridge;
  if (!bridge) return null;
  if (kept && Date.now() < kept.until) return kept.token;
  const token = await bridge.getLocalEnvironmentBearerToken();
  kept = token ? { token, until: Date.now() + KEEP_MS } : null;
  return token;
}

/** The server refused this token: drop it and sign in again. */
export async function renewDesktopPrimaryBearerToken(rejected: string): Promise<void> {
  kept = null;
  await window.desktopBridge?.getLocalEnvironmentBearerToken(rejected);
}
