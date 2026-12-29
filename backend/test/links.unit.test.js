import test from "node:test";
import assert from "node:assert/strict";
import {
    fetchSafeLinkPreview,
    isDisallowedIp,
    parseHtmlMetadata,
    parsePublicHttpUrl,
} from "../src/services/links.js";

test("isDisallowedIp blocks loopback, private RFC1918, CGNAT, link-local, and IPv6 ULA", () => {
    assert.equal(isDisallowedIp("127.0.0.1"), true);
    assert.equal(isDisallowedIp("10.0.0.5"), true);
    assert.equal(isDisallowedIp("172.16.4.1"), true);
    assert.equal(isDisallowedIp("192.168.1.10"), true);
    assert.equal(isDisallowedIp("169.254.169.254"), true);
    assert.equal(isDisallowedIp("100.64.0.1"), true);
    assert.equal(isDisallowedIp("::1"), true);
    assert.equal(isDisallowedIp("::ffff:127.0.0.1"), true);
    assert.equal(isDisallowedIp("fc00::1"), true);
    assert.equal(isDisallowedIp("fe80::1"), true);

    assert.equal(isDisallowedIp("93.184.216.34"), false);
    assert.equal(isDisallowedIp("2606:4700:4700::1111"), false);
});

test("parsePublicHttpUrl rejects non-http protocols, credentials, and internal hosts", () => {
    assert.ok(parsePublicHttpUrl("javascript:alert(1)").error);
    assert.ok(parsePublicHttpUrl("file:///etc/passwd").error);
    assert.ok(parsePublicHttpUrl("https://user:pass@example.com").error);
    assert.ok(parsePublicHttpUrl("http://localhost:3000/api").error);
    assert.ok(parsePublicHttpUrl("http://metadata.internal/latest").error);
    assert.ok(parsePublicHttpUrl("http://169.254.169.254/latest").error);

    const valid = parsePublicHttpUrl("https://www.example.com/docs?q=1");
    assert.equal(valid.error, undefined);
    assert.equal(valid.url.hostname, "www.example.com");
});

test("fetchSafeLinkPreview rejects DNS resolutions to private IPs and redirect SSRF", async () => {
    const privateDns = await fetchSafeLinkPreview("https://rebind.example.com", {
        lookup: async () => [{ address: "127.0.0.1", family: 4 }],
        fetchImpl: async () => {
            throw new Error("should not fetch");
        },
    });
    assert.equal(privateDns.status, 403);

    const redirectPrivate = await fetchSafeLinkPreview("https://public.example.com", {
        lookup: async (host) =>
            host === "public.example.com"
                ? [{ address: "93.184.216.34", family: 4 }]
                : [{ address: "10.0.0.1", family: 4 }],
        fetchImpl: async () =>
            new Response("", {
                status: 302,
                headers: { location: "http://127.0.0.1:8080/secret" },
            }),
    });
    assert.equal(redirectPrivate.status, 403);
});

test("fetchSafeLinkPreview extracts OpenGraph title, description, and siteName without external images", async () => {
    const res = await fetchSafeLinkPreview("https://www.krypt.example/article", {
        lookup: async () => [{ address: "93.184.216.34", family: 4 }],
        fetchImpl: async () =>
            new Response(
                `<!doctype html><html><head>
                    <meta property="og:title" content="End-to-End &amp; Privacy Guide">
                    <meta property="og:description" content="Zero-knowledge architecture walkthrough.">
                    <meta property="og:site_name" content="KRYPT Docs">
                    <meta property="og:image" content="https://tracker.evil/pixel.png">
                    <title>Fallback</title>
                </head></html>`,
                {
                    status: 200,
                    headers: { "content-type": "text/html; charset=utf-8" },
                }
            ),
    });

    assert.equal(res.error, undefined);
    assert.equal(res.preview.title, "End-to-End & Privacy Guide");
    assert.equal(res.preview.description, "Zero-knowledge architecture walkthrough.");
    assert.equal(res.preview.siteName, "KRYPT Docs");
    assert.equal(res.preview.domain, "krypt.example");
    assert.equal("image" in res.preview, false);
});

test("parseHtmlMetadata strips markup tags and falls back to title and domain", () => {
    const meta = parseHtmlMetadata(
        "<html><head><title>  Hello   <b>World</b> </title></head></html>",
        "https://docs.example.org/page"
    );
    assert.equal(meta.title, "Hello World");
    assert.equal(meta.domain, "docs.example.org");
    assert.equal(meta.siteName, "docs.example.org");
    assert.equal(meta.description, "");
});
