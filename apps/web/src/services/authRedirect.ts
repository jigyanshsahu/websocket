const BLOCKED_REDIRECT_PREFIXES = ["/login", "/register"];

const PROTECTED_ROUTE_PREFIXES = [
  "/chats",
  "/discover",
  "/profile",
  "/settings",
];

/**
 * Returns true if the given Next.js route path requires an authenticated user.
 */
export function isProtectedAppRoute(pathname: string): boolean {
  const clean = pathname.split("?")[0] || "/";
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  );
}

/**
 * Validates that a token has 3 base64url JWT segments, a subject claim, and
 * has not yet expired (`exp` in ms or seconds). Server API routes still perform
 * full HMAC-SHA256 & revoked-session checks on every request.
 */
export function hasUnexpiredJwtShape(token?: string | null): boolean {
  if (typeof token !== "string") return false;
  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3) return false;
  if (!parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p))) return false;

  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const jsonText =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf8");
    const payload = JSON.parse(jsonText) as { sub?: unknown; exp?: unknown };
    if (typeof payload.sub !== "string" || !payload.sub.trim()) return false;
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
      return false;
    }
    const expMs = payload.exp < 1e12 ? payload.exp * 1000 : payload.exp;
    return Date.now() < expMs;
  } catch {
    return false;
  }
}

export function hasPlausibleSessionCookies(
  sessionCookie?: string | null,
  clientTokenCookie?: string | null
): boolean {
  return (
    hasUnexpiredJwtShape(sessionCookie) ||
    hasUnexpiredJwtShape(clientTokenCookie)
  );
}

/**
 * Validates that a post-authentication redirect path stays strictly
 * same-origin internal (rejecting protocol-relative //, absolute URLs,
 * control characters, and auth pages to prevent open-redirect loops).
 */
export function sanitizeInternalRedirect(rawPath?: string | null): string | null {
  if (typeof rawPath !== "string") return null;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  if (/[\r\n\t]/.test(trimmed)) return null;
  const lower = trimmed.toLowerCase();
  if (
    BLOCKED_REDIRECT_PREFIXES.some(
      (prefix) => lower === prefix || lower.startsWith(`${prefix}?`) || lower.startsWith(`${prefix}/`)
    )
  ) {
    return null;
  }
  return trimmed;
}

export function resolvePostAuthDestination({
  pendingConnectUsername,
  postAuthRedirect,
}: {
  pendingConnectUsername?: string | null;
  postAuthRedirect?: string | null;
}): string {
  if (pendingConnectUsername) return "/discover";
  return sanitizeInternalRedirect(postAuthRedirect) || "/chats";
}
