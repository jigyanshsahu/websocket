import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

export const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
});

pool.on("error", (err) => {
    console.error("Unexpected PostgreSQL pool error:", err.message);
});

export function query(text, params) {
    return pool.query(text, params);
}

export async function pingDb() {
    await pool.query("SELECT 1");
}

export async function initDb() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id UUID PRIMARY KEY,
            phone VARCHAR(24) NOT NULL UNIQUE,
            name VARCHAR(120) NOT NULL,
            username VARCHAR(32) NOT NULL UNIQUE,
            bio TEXT NOT NULL DEFAULT 'New on KRYPT.',
            avatar TEXT NOT NULL DEFAULT '',
            verified_devices INTEGER NOT NULL DEFAULT 1,
            passcode_label VARCHAR(64) NOT NULL DEFAULT '6-digit PIN',
            blocked_count INTEGER NOT NULL DEFAULT 0,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    // Seed default demo account idempotently so login works out of the box
    await pool.query(
        `
        INSERT INTO users (
            id,
            phone,
            name,
            username,
            bio,
            avatar,
            verified_devices,
            passcode_label,
            blocked_count
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT DO NOTHING;
        `,
        [
            "00000000-0000-4000-8000-000000000001",
            "+15550192834",
            "Clara Vance",
            "claravance",
            "Bookbinder & typographer. Quietly reading in Lisbon.",
            "https://lh3.googleusercontent.com/aida-public/AB6AXuDkUUfb01sGj_UIKREzpZo-vL2bNbBEXRpPzfnx6Wb8XR0eft-1yUwVlycmjJ9LzZY61VbUjrtGM43SCMKFs84nH9Jz5A5Bnm2ACKuyJ2QJBHkrlrZ4jjX84IVt8dDaTaQChUWuQCzvzQxPxWYN0wYBwx5uLsygZmyMvQ-Rk8CKl_EoD_9_-AJww7AViA997_TPjIV3kKrJ9Ux3qMH7TzvK5etk1uiE6Yrt-tfAxegm",
            2,
            "Face ID & 6-digit PIN",
            0,
        ]
    );
}

export async function closeDb() {
    await pool.end();
}
