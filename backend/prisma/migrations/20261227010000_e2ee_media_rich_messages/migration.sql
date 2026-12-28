-- E2EE device keys, encrypted key backups, rich messaging (edit/delete/reactions/replies), and encrypted attachments

CREATE TABLE IF NOT EXISTS "device_keys" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "public_key" TEXT NOT NULL,
    "key_algorithm" VARCHAR(32) NOT NULL DEFAULT 'x25519',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ,

    CONSTRAINT "device_keys_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "device_keys_session_id_key" UNIQUE ("session_id"),
    CONSTRAINT "device_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "device_keys_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "user_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "idx_device_keys_user" ON "device_keys"("user_id");

CREATE TABLE IF NOT EXISTS "key_backups" (
    "user_id" UUID NOT NULL,
    "encrypted_private_keys" TEXT NOT NULL,
    "kdf_salt" TEXT NOT NULL,
    "kdf_params" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "key_backups_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "key_backups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "messages"
    ALTER COLUMN "body" SET DEFAULT '',
    ADD COLUMN IF NOT EXISTS "ciphertext" TEXT,
    ADD COLUMN IF NOT EXISTS "nonce" TEXT,
    ADD COLUMN IF NOT EXISTS "sender_device_id" UUID,
    ADD COLUMN IF NOT EXISTS "key_envelopes" JSONB,
    ADD COLUMN IF NOT EXISTS "reply_to_id" UUID,
    ADD COLUMN IF NOT EXISTS "attachment_meta" JSONB,
    ADD COLUMN IF NOT EXISTS "edited_at" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'messages_reply_to_id_fkey'
    ) THEN
        ALTER TABLE "messages"
            ADD CONSTRAINT "messages_reply_to_id_fkey"
            FOREIGN KEY ("reply_to_id") REFERENCES "messages"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "message_reactions" (
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "emoji" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_reactions_pkey" PRIMARY KEY ("message_id", "user_id", "emoji"),
    CONSTRAINT "message_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "message_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
