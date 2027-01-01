import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEmail } from "../src/services/auth.js";
import {
    buildOtpEmailContent,
    createResendOtpProvider,
    createSmtpOtpProvider,
    maskEmail as maskEmailService,
    resolveSmtpSettings,
} from "../src/services/email.js";
import { redactValue } from "../src/logger.js";
import {
    generateOtpCode,
    otpStorageKey,
    resolveOtpProvider,
} from "../src/services/otp.js";

test("normalizeEmail trims, lowercases, and validates email syntax", () => {
    assert.equal(normalizeEmail("  User.Name+dev@Gmail.COM "), "user.name+dev@gmail.com");
    assert.equal(normalizeEmail("not-an-email"), null);
    assert.equal(normalizeEmail("missing@tld"), null);
    assert.equal(normalizeEmail(""), null);
});

test("resolveSmtpSettings auto-detects Gmail/Outlook/Yahoo SMTP hosts from personal email", () => {
    const gmail = resolveSmtpSettings({
        smtpUser: "personal.dev@gmail.com",
        smtpPass: "app-password-16ch",
    });
    assert.equal(gmail.configured, true);
    assert.equal(gmail.host, "smtp.gmail.com");
    assert.equal(gmail.port, 465);
    assert.equal(gmail.secure, true);
    assert.match(gmail.from, /personal\.dev@gmail\.com/);

    const outlook = resolveSmtpSettings({
        smtpUser: "alex@outlook.com",
        smtpPass: "secret",
    });
    assert.equal(outlook.configured, true);
    assert.equal(outlook.host, "smtp-mail.outlook.com");
    assert.equal(outlook.port, 587);
    assert.equal(outlook.secure, false);

    const incomplete = resolveSmtpSettings({
        smtpUser: "onlyuser@gmail.com",
        smtpPass: "",
    });
    assert.equal(incomplete.configured, false);
});

test("createSmtpOtpProvider sends HTML and text OTP email through nodemailer transport", async () => {
    const sentMessages = [];
    const mockTransport = {
        async sendMail(mail) {
            sentMessages.push(mail);
            return { messageId: "<mock-1@gmail.com>" };
        },
    };

    const provider = createSmtpOtpProvider({
        cfg: {
            smtpUser: "sender.personal@gmail.com",
            smtpPass: "app-pass",
            otpTtlMs: 300_000,
        },
        createTransport: () => mockTransport,
    });

    assert.equal(provider.name, "smtp");
    assert.equal(provider.isConfigured, true);

    await provider.sendOtp("recipient@example.com", "849201");
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].to, "recipient@example.com");
    assert.match(sentMessages[0].from, /sender\.personal@gmail\.com/);
    assert.match(sentMessages[0].subject, /849201/);
    assert.match(sentMessages[0].text, /849201/);
    assert.match(sentMessages[0].html, /849201/);
});

test("otpStorageKey and resolveOtpProvider isolate email keys and select SMTP when configured", () => {
    assert.equal(otpStorageKey("Alice@Example.com", "email"), "email:alice@example.com");
    assert.equal(otpStorageKey("+15550192834", "phone"), "+15550192834");

    const emailProvider = resolveOtpProvider(
        {
            isProduction: false,
            otpProvider: "dev",
            smtpUser: "sender@gmail.com",
            smtpPass: "secret",
            otpTtlMs: 300_000,
        },
        "email"
    );
    assert.equal(emailProvider.name, "smtp");

    const codeWhenSmtp = generateOtpCode(true, "123456");
    assert.match(codeWhenSmtp, /^\d{6}$/);
});

test("logger redacts smtpPass and masks email addresses", () => {
    assert.equal(maskEmailService("john.doe@gmail.com"), "jo***@gmail.com");
    const redacted = redactValue({
        email: "john.doe@gmail.com",
        smtpPass: "super-secret-app-pw",
        code: "849201",
    });
    assert.equal(redacted.email, "jo***@gmail.com");
    assert.equal(redacted.smtpPass, "[REDACTED]");
    assert.equal(redacted.code, "[REDACTED]");

    const emailPayload = buildOtpEmailContent({ code: "123456", expiresMinutes: 5 });
    assert.match(emailPayload.text, /5 minutes/);
});


test("createResendOtpProvider sends OTP via Resend HTTPS API", async () => {
    let calledUrl = "";
    let calledInit = null;
    const provider = createResendOtpProvider({
        cfg: {
            resendApiKey: "re_test_123",
            emailFrom: "KRYPT <noreply@krypt.app>",
            otpTtlMs: 300_000,
        },
        fetchImpl: async (url, init) => {
            calledUrl = url;
            calledInit = init;
            return { ok: true, status: 200 };
        },
    });
    await provider.sendOtp("alice@example.com", "654321");
    assert.equal(calledUrl, "https://api.resend.com/emails");
    assert.equal(calledInit.method, "POST");
    assert.equal(calledInit.headers.Authorization, "Bearer re_test_123");
    assert.match(calledInit.body, /654321/);
    assert.match(calledInit.body, /alice@example\.com/);
});

test("logger redacts resendApiKey", () => {
    const redacted = redactValue({ resendApiKey: "re_secret_key" });
    assert.equal(redacted.resendApiKey, "[REDACTED]");
});
