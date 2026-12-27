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
            appearance VARCHAR(16) NOT NULL DEFAULT 'light',
            read_receipts BOOLEAN NOT NULL DEFAULT TRUE,
            message_previews BOOLEAN NOT NULL DEFAULT TRUE,
            last_seen_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
    `);

    await pool.query(`
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS appearance VARCHAR(16) NOT NULL DEFAULT 'light',
        ADD COLUMN IF NOT EXISTS read_receipts BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS message_previews BOOLEAN NOT NULL DEFAULT TRUE;
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS user_sessions (
            id UUID PRIMARY KEY,
            user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            device_label VARCHAR(120) NOT NULL DEFAULT 'Web Browser',
            user_agent TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            revoked_at TIMESTAMPTZ
        );
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active
        ON user_sessions (user_id, last_seen_at DESC)
        WHERE revoked_at IS NULL;
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS blocked_users (
            blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (blocker_id, blocked_id)
        );
    `);

    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_blocked_users_blocked
        ON blocked_users (blocked_id);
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
        CREATE TABLE IF NOT EXISTS connection_requests (
            id UUID PRIMARY KEY,
            requester_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status VARCHAR(16) NOT NULL DEFAULT 'pending',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            responded_at TIMESTAMPTZ
        );
    `);

    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_connection_requests_pending_pair
        ON connection_requests (
            LEAST(requester_id, recipient_id),
            GREATEST(requester_id, recipient_id)
        )
        WHERE status = 'pending';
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

    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_msg_id
        ON messages (conversation_id, sender_id, client_msg_id)
        WHERE client_msg_id IS NOT NULL;
    `);

    // Seed demo accounts idempotently so 1-user and 2-user login/discovery work out of the box
    const seededUsers = [
        [
            "00000000-0000-4000-8000-000000000001",
            "+15550192834",
            "Clara Vance",
            "claravance",
            "Bookbinder & typographer. Quietly reading in Lisbon.",
            "",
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
            "",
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
            "",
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

    // Ensure seeded demo accounts start with the default avatar unless customized
    await pool.query(`
        UPDATE users
        SET avatar = ''
        WHERE id IN (
            '00000000-0000-4000-8000-000000000001',
            '00000000-0000-4000-8000-000000000002',
            '00000000-0000-4000-8000-000000000003'
        )
        AND avatar LIKE 'https://lh3.googleusercontent.com/aida-public/%';
    `);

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

    // Ensure seeded Clara <-> Elena starter pair are mutually connected
    await pool.query(`
        INSERT INTO user_contacts (owner_id, contact_id)
        SELECT a.id, b.id
        FROM users a
        JOIN users b ON a.id <> b.id
        WHERE a.id IN ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002')
          AND b.id IN ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002')
          AND EXISTS (
              SELECT 1 FROM conversations
              WHERE id = '10000000-0000-4000-8000-000000000001'
          )
        ON CONFLICT DO NOTHING;
    `);
}

export async function closeDb() {
    await pool.end();
}
