import dns from "dns/promises";
import net from "net";

const MAX_URL_LENGTH = 2048;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 4000;

function ipv4ToInt(ip) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
        return null;
    }
    return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidr4(ipInt, baseStr, prefixLen) {
    const baseInt = ipv4ToInt(baseStr);
    if (baseInt === null) return false;
    const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
    return (ipInt & mask) === (baseInt & mask);
}

export function isDisallowedIp(rawIp) {
    if (!rawIp || typeof rawIp !== "string") return true;
    let ip = rawIp.trim().toLowerCase();
    const zoneIdx = ip.indexOf("%");
    if (zoneIdx >= 0) ip = ip.slice(0, zoneIdx);

    if (ip.startsWith("::ffff:")) {
        ip = ip.slice(7);
    }

    const ver = net.isIP(ip);
    if (ver === 4) {
        const num = ipv4ToInt(ip);
        if (num === null) return true;
        return (
            inCidr4(num, "0.0.0.0", 8) ||
            inCidr4(num, "10.0.0.0", 8) ||
            inCidr4(num, "100.64.0.0", 10) ||
            inCidr4(num, "127.0.0.0", 8) ||
            inCidr4(num, "169.254.0.0", 16) ||
            inCidr4(num, "172.16.0.0", 12) ||
            inCidr4(num, "192.0.0.0", 24) ||
            inCidr4(num, "192.0.2.0", 24) ||
            inCidr4(num, "192.168.0.0", 16) ||
            inCidr4(num, "198.18.0.0", 15) ||
            inCidr4(num, "198.51.100.0", 24) ||
            inCidr4(num, "203.0.113.0", 24) ||
            inCidr4(num, "224.0.0.0", 4) ||
            inCidr4(num, "240.0.0.0", 4)
        );
    }

    if (ver === 6) {
        if (ip === "::" || ip === "::1") return true;
        const firstHextet = parseInt(ip.split(":")[0] || "0", 16);
        if (Number.isNaN(firstHextet)) return true;
        // Unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
        if ((firstHextet & 0xfe00) === 0xfc00) return true;
        if ((firstHextet & 0xffc0) === 0xfe80) return true;
        if ((firstHextet & 0xff00) === 0xff00) return true;
        return false;
    }

    return true;
}

export function parsePublicHttpUrl(rawUrl) {
    if (typeof rawUrl !== "string") {
        return { error: "URL is required" };
    }
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > MAX_URL_LENGTH) {
        return { error: "URL length is invalid" };
    }

    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return { error: "Malformed URL" };
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { error: "Only http and https URLs are supported" };
    }
    if (parsed.username || parsed.password) {
        return { error: "Embedded URL credentials are not allowed" };
    }

    const host = parsed.hostname.toLowerCase();
    if (
        !host ||
        host === "localhost" ||
        host.endsWith(".localhost") ||
        host.endsWith(".local") ||
        host.endsWith(".internal")
    ) {
        return { error: "Local and internal hostnames are not allowed" };
    }
    if (net.isIP(host) && isDisallowedIp(host)) {
        return { error: "Private or reserved IP addresses are not allowed" };
    }

    return { url: parsed };
}

function decodeHtmlEntities(input) {
    return input
        .replace(/&#(\d+);/g, (_m, dec) => {
            const code = Number(dec);
            return Number.isFinite(code) && code > 0 && code < 0x10ffff
                ? String.fromCodePoint(code)
                : "";
        })
        .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) && code > 0 && code < 0x10ffff
                ? String.fromCodePoint(code)
                : "";
        })
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&");
}

function cleanText(raw, maxLen) {
    if (!raw || typeof raw !== "string") return "";
    return decodeHtmlEntities(raw.replace(/<[^>]*>/g, " "))
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maxLen);
}

function extractMetaAttr(html, keyName) {
    const metaTags = html.match(/<meta\s+[^>]*>/gi) || [];
    const targetLower = keyName.toLowerCase();
    for (const tag of metaTags) {
        const attrMatches = [
            ...tag.matchAll(/([a-zA-Z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g),
        ];
        const attrs = new Map();
        for (const m of attrMatches) {
            attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? "");
        }
        const prop = (attrs.get("property") || attrs.get("name") || "").toLowerCase();
        if (prop === targetLower && attrs.get("content")) {
            return attrs.get("content");
        }
    }
    return "";
}

export function parseHtmlMetadata(html, pageUrl) {
    const parsedUrl = new URL(pageUrl);
    const domain = parsedUrl.hostname.replace(/^www\./i, "");

    const ogTitle = extractMetaAttr(html, "og:title");
    const twTitle = extractMetaAttr(html, "twitter:title");
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawTitle = ogTitle || twTitle || (titleMatch ? titleMatch[1] : "");

    const ogDesc = extractMetaAttr(html, "og:description");
    const metaDesc = extractMetaAttr(html, "description");
    const twDesc = extractMetaAttr(html, "twitter:description");
    const rawDesc = ogDesc || metaDesc || twDesc;

    const ogSite = extractMetaAttr(html, "og:site_name");

    return {
        url: parsedUrl.toString(),
        domain,
        siteName: cleanText(ogSite, 80) || domain,
        title: cleanText(rawTitle, 160) || domain,
        description: cleanText(rawDesc, 280),
    };
}

async function resolveAndValidateHost(hostname, lookupFn) {
    if (net.isIP(hostname)) {
        if (isDisallowedIp(hostname)) {
            return { error: "Private or reserved IP addresses are not allowed", status: 403 };
        }
        return { ok: true };
    }

    let records;
    try {
        records = await lookupFn(hostname, { all: true });
    } catch {
        return { error: "Could not resolve target hostname", status: 502 };
    }
    if (!Array.isArray(records) || records.length === 0) {
        return { error: "Could not resolve target hostname", status: 502 };
    }
    for (const rec of records) {
        if (isDisallowedIp(rec.address)) {
            return {
                error: "Target resolves to a disallowed private or local address",
                status: 403,
            };
        }
    }
    return { ok: true };
}

async function readBoundedText(response, maxBytes) {
    if (!response.body || typeof response.body.getReader !== "function") {
        const text = await response.text();
        return text.slice(0, maxBytes);
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let total = 0;
    let out = "";
    try {
        while (total < maxBytes) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            const remaining = maxBytes - total;
            const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
            total += slice.byteLength;
            out += decoder.decode(slice, { stream: true });
            if (value.byteLength > remaining) break;
        }
        out += decoder.decode();
    } finally {
        await reader.cancel().catch(() => {});
    }
    return out;
}

export async function fetchSafeLinkPreview(
    rawUrl,
    { lookup = dns.lookup, fetchImpl = fetch } = {}
) {
    let current = parsePublicHttpUrl(rawUrl);
    if (current.error) {
        return { error: current.error, status: 400 };
    }

    let currentUrl = current.url;
    let response = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const dnsCheck = await resolveAndValidateHost(currentUrl.hostname, lookup);
        if (dnsCheck.error) {
            return dnsCheck;
        }

        try {
            response = await fetchImpl(currentUrl.toString(), {
                method: "GET",
                redirect: "manual",
                signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
                headers: {
                    Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
                    "User-Agent": "KRYPT-LinkPreview/1.0",
                },
            });
        } catch {
            return { error: "Could not reach URL for preview", status: 502 };
        }

        if (response.status >= 300 && response.status < 400) {
            const location = response.headers.get("location");
            if (!location || hop === MAX_REDIRECTS) {
                return { error: "Too many redirects", status: 502 };
            }
            let nextRaw;
            try {
                nextRaw = new URL(location, currentUrl).toString();
            } catch {
                return { error: "Invalid redirect target", status: 400 };
            }
            current = parsePublicHttpUrl(nextRaw);
            if (current.error) {
                return { error: current.error, status: 403 };
            }
            currentUrl = current.url;
            continue;
        }
        break;
    }

    if (!response || !response.ok) {
        return { error: "URL returned no previewable page", status: 502 };
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
        const domain = currentUrl.hostname.replace(/^www\./i, "");
        return {
            preview: {
                url: currentUrl.toString(),
                domain,
                siteName: domain,
                title: domain,
                description: "",
            },
        };
    }

    const html = await readBoundedText(response, MAX_HTML_BYTES);
    return {
        preview: parseHtmlMetadata(html, currentUrl.toString()),
    };
}
