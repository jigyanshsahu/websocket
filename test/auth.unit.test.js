import test from "node:test";
import assert from "node:assert/strict";
import {
    createOtpChallenge,
    normalizePhone,
    parseDeviceLabel,
    sanitizeUsername,
    signToken,
    verifyOtpChallenge,
    verifyToken,
} from "../src/auth.js";

test("normalizePhone normalizes country code and strips punctuation", () => {
    assert.equal(normalizePhone("+1", "(555) 019-2834"), "+15550192834");
    assert.equal(normalizePhone("44", "7700 900123"), "+447700900123");
    assert.equal(normalizePhone("+1", "123"), null);
    assert.equal(normalizePhone("+1", ""), null);
});

test("sanitizeUsername lowercases and strips unsupported characters", () => {
    assert.equal(sanitizeUsername("  Clara.Vance_99! "), "clara.vance_99");
    assert.equal(sanitizeUsername("A B C"), "abc");
});

test("parseDeviceLabel extracts readable browser and OS labels", () => {
    assert.equal(
        parseDeviceLabel(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36"
        ),
        "Chrome on Windows"
    );
    assert.equal(
        parseDeviceLabel(
            "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
        ),
        "Safari on iOS"
    );
    assert.equal(parseDeviceLabel(""), "Unknown Device");
});

test("signToken and verifyToken verify valid tokens and reject tampered or expired ones", () => {
    const token = signToken({ type: "session", sub: "user-1", jti: "sess-1" }, 60_000);
    const verified = verifyToken(token);
    assert.equal(verified?.sub, "user-1");
    assert.equal(verified?.jti, "sess-1");

    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.tampered_sig`;
    assert.equal(verifyToken(tampered), null);

    const expired = signToken({ type: "session", sub: "user-1" }, -1000);
    assert.equal(verifyToken(expired), null);
});

test("createOtpChallenge and verifyOtpChallenge enforce format and verify codes", () => {
    const phone = "+15559990000";
    const issued = createOtpChallenge(phone);
    assert.equal(issued.length, 6);

    const tooShort = verifyOtpChallenge(phone, "123");
    assert.equal(tooShort.ok, false);

    const ok = verifyOtpChallenge(phone, issued);
    assert.equal(ok.ok, true);
});
