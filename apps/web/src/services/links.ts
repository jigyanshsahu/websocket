export interface ParsedTextSegment {
  type: "text" | "link";
  value: string;
}

const HTTP_URL_RE = /https?:\/\/[^\s<>"'`)\]]+/gi;

function stripTrailingUrlPunctuation(raw: string): string {
  let out = raw;
  while (/[.,!?;:'"]$/.test(out)) {
    out = out.slice(0, -1);
  }
  return out;
}

export function extractFirstHttpUrl(text: string): string | null {
  if (!text) return null;
  const matches = text.match(HTTP_URL_RE);
  if (!matches || matches.length === 0) return null;
  return stripTrailingUrlPunctuation(matches[0]);
}

export function splitTextWithLinks(text: string): ParsedTextSegment[] {
  if (!text) return [];
  const segments: ParsedTextSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(HTTP_URL_RE)) {
    const start = match.index ?? 0;
    const rawMatched = match[0];
    const cleanUrl = stripTrailingUrlPunctuation(rawMatched);

    if (start > lastIndex) {
      segments.push({ type: "text", value: text.slice(lastIndex, start) });
    }
    if (isSafeExternalHttpUrl(cleanUrl)) {
      segments.push({ type: "link", value: cleanUrl });
      const trailing = rawMatched.slice(cleanUrl.length);
      if (trailing) {
        segments.push({ type: "text", value: trailing });
      }
    } else {
      segments.push({ type: "text", value: rawMatched });
    }
    lastIndex = start + rawMatched.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: "text", value: text.slice(lastIndex) });
  }

  return segments;
}

export function isSafeExternalHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function formatLinkDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return rawUrl;
  }
}

export function buildFriendInviteLink(
  username: string,
  originOverride?: string
): string {
  const cleanUser = username.trim().replace(/^@+/, "");
  const origin =
    originOverride ||
    (typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://krypt.app");
  return `${origin}/?connect=${encodeURIComponent(cleanUser)}`;
}

export function extractConnectUsernameFromQr(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (
      trimmed.includes("://") ||
      trimmed.includes("?connect=") ||
      trimmed.includes("?username=")
    ) {
      const normalized =
        trimmed.startsWith("http://") ||
        trimmed.startsWith("https://") ||
        trimmed.startsWith("krypt://")
          ? trimmed
          : `https://krypt.local/${trimmed.replace(/^\/+/, "")}`;
      const parsed = new URL(normalized);
      const connectParam =
        parsed.searchParams.get("connect") ||
        parsed.searchParams.get("username") ||
        parsed.searchParams.get("u");
      if (connectParam) {
        return connectParam.trim().replace(/^@+/, "").toLowerCase();
      }
      if (parsed.protocol === "krypt:") {
        const pathHandle = parsed.pathname.replace(/^\/+/, "").trim();
        if (pathHandle && parsed.hostname === "connect") {
          return pathHandle.replace(/^@+/, "").toLowerCase();
        }
      }
    }
  } catch {
    // Fall back to direct handle extraction
  }
  return trimmed.replace(/^@+/, "").toLowerCase();
}
