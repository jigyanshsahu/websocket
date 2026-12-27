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
            last_seen_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    await pool.query(`
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS user_contacts (
            owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            contact_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (owner_id, contact_id)
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS conversations (
            id UUID PRIMARY KEY,
            direct_key VARCHAR(100) NOT NULL UNIQUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS conversation_participants (
            conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            last_read_at TIMESTAMPTZ,
            cleared_at TIMESTAMPTZ,
            PRIMARY KEY (conversation_id, user_id)
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS messages (
            id UUID PRIMARY KEY,
            conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            client_msg_id VARCHAR(128),
            body TEXT NOT NULL,
            status VARCHAR(16) NOT NULL DEFAULT 'sent',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
        ON messages (conversation_id, created_at ASC);
    `);

    // Seed demo accounts idempotently so 1-user and 2-user login/discovery work out of the box
    const seededUsers = [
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
        ],
        [
            "00000000-0000-4000-8000-000000000002",
            "+15550148821",
            "Elena Rostova",
            "elena.v",
            "Editorial director & film photographer.",
            "https://lh3.googleusercontent.com/aida-public/AB6AXuC_QuAX2qM70-h5Q1VKYYUfqXUB6ugj9zEKpTBROXyVPHi0LR090Iy0n0iIJ4KmnGoG4lUA2qfAoUkvTl0Y4sIJhI-VmiYrElAihHsRK1WLBhXkkCVd8E8VrHW427EbeDkBkuTTXN8c_prcwWTLWc_giHZ228tHsQ9RsMJnaMNy7nS34DYhbOFO3z-U9vFuzQmmrZDtzR5W8KUE2uNx-OGQClSNAJ49N7lYO2EdpSDn",
            1,
            "6-digit PIN",
            0,
        ],
        [
            "00000000-0000-4000-8000-000000000003",
            "+15550190003",
            "Sora Takahashi",
            "sorat",
            "Type designer & ceramicist.",
            "https://lh3.googleusercontent.com/aida-public/AB6AXuBHPxeqUh3giSkStdmegv6qRe8qQHQuM8EcSKkgkkutiCI7dAy2tA6ThaKE_8LecijjAIvz5VgDMi-b7A0lp4QagphhomwLspEF8SCSI4STAkkWPKE3r1XxwnCNHzupRIMroYNIwOOtYoYck3YxSDRDTqsDifGOdwjxnCXW54XAngEqhrug6bta1_XRSxQKIcur1SCjyz3-LFnW3A-aVyh8J28u-78GaZhO-kZMyJSv",
            1,
            "6-digit PIN",
            0,
        ],
    ];

    for (const userRow of seededUsers) {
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
            userRow
        );
    }

    // Seed one starter conversation between Clara and Elena if no conversations exist yet
    const { rows: convCountRows } = await pool.query(
        "SELECT COUNT(*)::int AS count FROM conversations;"
    );
    if ((convCountRows[0]?.count ?? 0) === 0) {
        const claraId = "00000000-0000-4000-8000-000000000001";
        const elenaId = "00000000-0000-4000-8000-000000000002";
        const convId = "10000000-0000-4000-8000-000000000001";
        const directKey = [claraId, elenaId].sort().join("::");

        await pool.query(
            `
            INSERT INTO conversations (id, direct_key)
            VALUES ($1, $2)
            ON CONFLICT DO NOTHING;
            `,
            [convId, directKey]
        );
        await pool.query(
            `
            INSERT INTO conversation_participants (conversation_id, user_id, last_read_at)
            VALUES ($1, $2, NOW() - INTERVAL '10 minutes'), ($1, $3, NOW())
            ON CONFLICT DO NOTHING;
            `,
            [convId, claraId, elenaId]
        );
        await pool.query(
            `
            INSERT INTO messages (id, conversation_id, sender_id, body, status, created_at)
            VALUES (
                '20000000-0000-4000-8000-000000000001',
                $1,
                $2,
                'Good morning! Ready to test real-time KRYPT messaging?',
                'delivered',
                NOW() - INTERVAL '2 minutes'
            )
            ON CONFLICT DO NOTHING;
            `,
            [convId, elenaId]
        );
    }
}

export async function closeDb() {
    await pool.end();
}
