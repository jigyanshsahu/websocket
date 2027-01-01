import nodemailer from "nodemailer";
import { config } from "../config.js";
import { logger } from "../logger.js";

const KNOWN_HOSTS = {
    "gmail.com": { host: "smtp.gmail.com", port: 465, secure: true },
    "googlemail.com": { host: "smtp.gmail.com", port: 465, secure: true },
    "outlook.com": { host: "smtp-mail.outlook.com", port: 587, secure: false },
    "hotmail.com": { host: "smtp-mail.outlook.com", port: 587, secure: false },
    "live.com": { host: "smtp-mail.outlook.com", port: 587, secure: false },
    "yahoo.com": { host: "smtp.mail.yahoo.com", port: 465, secure: true },
    "icloud.com": { host: "smtp.mail.mail.me.com", port: 587, secure: false },
};

export function maskEmail(email) {
    const str = String(email || "").trim();
    const at = str.indexOf("@");
    if (at <= 1) return "***";
    const local = str.slice(0, at);
    const domain = str.slice(at + 1);
    const visible = local.slice(0, Math.min(2, local.length));
    return `${visible}***@${domain}`;
}

export function resolveSmtpSettings(cfg = config) {
    const user = String(cfg.smtpUser || "").trim();
    const pass = String(cfg.smtpPass || "").trim();
    let host = String(cfg.smtpHost || "").trim();
    let port = Number(cfg.smtpPort || 0);
    let secure = cfg.smtpSecure;

    if (!host && user.includes("@")) {
        const domain = user.split("@")[1]?.toLowerCase();
        const preset = domain ? KNOWN_HOSTS[domain] : null;
        if (preset) {
            host = preset.host;
            if (!port) port = preset.port;
            if (secure === undefined || secure === null) secure = preset.secure;
        }
    }

    if (!port) {
        port = secure === true ? 465 : 587;
    }
    if (secure === undefined || secure === null) {
        secure = port === 465;
    }

    const from =
        String(cfg.smtpFrom || "").trim() ||
        (user ? `"KRYPT Messenger" <${user}>` : "notifications@krypt.local");

    return {
        configured: Boolean(host && user && pass),
        host,
        port,
        secure: Boolean(secure),
        user,
        pass,
        from,
    };
}

export function createNodemailerTransport(smtpSettings = resolveSmtpSettings()) {
    if (!smtpSettings.configured) {
        throw new Error(
            "SMTP email credentials are not configured (set SMTP_USER and SMTP_PASS)"
        );
    }

    return nodemailer.createTransport({
        host: smtpSettings.host,
        port: smtpSettings.port,
        secure: smtpSettings.secure,
        auth: {
            user: smtpSettings.user,
            pass: smtpSettings.pass,
        },
    });
}

export function buildOtpEmailContent({ code, expiresMinutes }) {
    const text = [
        `Your KRYPT verification code is: ${code}`,
        "",
        `This code expires in ${expiresMinutes} minute${
            expiresMinutes === 1 ? "" : "s"
        }.`,
        "If you did not request this code, you can safely ignore this email.",
    ].join("\n");

    const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#fbf8fc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#171815;">
    <div style="max-width:460px;margin:0 auto;background:#ffffff;border:2px solid #171815;border-radius:20px;padding:28px;box-shadow:0 4px 0 #171815;">
      <div style="display:inline-block;padding:6px 12px;border-radius:999px;background:#ffd9e3;color:#3e001f;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;">
        KRYPT Verification
      </div>
      <h1 style="margin:16px 0 8px;font-size:22px;line-height:1.25;">Your one-time verification code</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#4a4455;">
        Enter this 6-digit code in KRYPT to verify your email address. It expires in ${expiresMinutes} minute${
            expiresMinutes === 1 ? "" : "s"
        }.
      </p>
      <div style="background:#f6f2f7;border:2px solid #171815;border-radius:14px;padding:16px;text-align:center;font-family:monospace;font-size:30px;font-weight:800;letter-spacing:8px;color:#630ed4;">
        ${code}
      </div>
      <p style="margin:20px 0 0;font-size:12px;color:#7b7487;">
        If you didn't request this code, someone may have mistyped their email address.
      </p>
    </div>
  </body>
</html>`;

    return {
        subject: `Your KRYPT verification code: ${code}`,
        text,
        html,
    };
}

export function createSmtpOtpProvider({
    cfg = config,
    createTransport = createNodemailerTransport,
} = {}) {
    const smtp = resolveSmtpSettings(cfg);
    return {
        name: "smtp",
        isConfigured: smtp.configured,
        async sendOtp(toEmail, code) {
            if (!smtp.configured) {
                throw new Error(
                    "SMTP credentials are missing. Configure SMTP_USER and SMTP_PASS (and optionally SMTP_HOST/SMTP_PORT)."
                );
            }
            const transporter = createTransport(smtp);
            const expiresMinutes = Math.max(
                1,
                Math.floor((cfg.otpTtlMs || 300_000) / 60_000)
            );
            const content = buildOtpEmailContent({ code, expiresMinutes });

            await transporter.sendMail({
                from: smtp.from,
                to: toEmail,
                subject: content.subject,
                text: content.text,
                html: content.html,
            });

            logger.info("Email OTP sent via SMTP", {
                email: maskEmail(toEmail),
                host: smtp.host,
            });
        },
    };
}


export function createResendOtpProvider({
    cfg = config,
    fetchImpl = fetch,
} = {}) {
    const apiKey = String(cfg.resendApiKey || "").trim();
    const from = String(cfg.emailFrom || cfg.smtpFrom || "").trim();
    return {
        name: "resend",
        isConfigured: Boolean(apiKey && from),
        async sendOtp(toEmail, code) {
            if (!apiKey || !from) {
                throw new Error(
                    "Resend credentials are missing. Configure RESEND_API_KEY and EMAIL_FROM."
                );
            }
            const expiresMinutes = Math.max(
                1,
                Math.floor((cfg.otpTtlMs || 300_000) / 60_000)
            );
            const content = buildOtpEmailContent({ code, expiresMinutes });

            const res = await fetchImpl("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    from,
                    to: [toEmail],
                    subject: content.subject,
                    text: content.text,
                    html: content.html,
                }),
            });

            if (!res.ok) {
                const detail = await res.text().catch(() => "");
                throw new Error(
                    `Resend email failed (${res.status}): ${detail.slice(0, 200)}`
                );
            }

            logger.info("Email OTP sent via Resend", {
                email: maskEmail(toEmail),
            });
        },
    };
}
