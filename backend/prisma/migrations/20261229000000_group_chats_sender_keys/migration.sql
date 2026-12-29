-- Group chats, member roles, system messages, and Sender Key distributions

ALTER TABLE "conversations"
    ALTER COLUMN "direct_key" DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS "is_group" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "title" VARCHAR(120) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS "description" TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS "avatar" TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS "created_by_id" UUID,
    ADD COLUMN IF NOT EXISTS "sender_key_epoch" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "conversation_participants"
    ADD COLUMN IF NOT EXISTS "role" VARCHAR(16) NOT NULL DEFAULT 'member',
    ADD COLUMN IF NOT EXISTS "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "messages"
    ADD COLUMN IF NOT EXISTS "message_type" VARCHAR(16) NOT NULL DEFAULT 'chat',
    ADD COLUMN IF NOT EXISTS "sender_key_id" INTEGER,
    ADD COLUMN IF NOT EXISTS "sender_chain_iter" INTEGER,
    ADD COLUMN IF NOT EXISTS "sender_signature" TEXT;

CREATE TABLE IF NOT EXISTS "group_sender_key_distributions" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_user_id" UUID NOT NULL,
    "sender_session_id" UUID NOT NULL,
    "recipient_user_id" UUID NOT NULL,
    "recipient_session_id" UUID NOT NULL,
    "epoch" INTEGER NOT NULL DEFAULT 1,
    "key_id" INTEGER NOT NULL,
    "envelope_json" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_sender_key_distributions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "group_sender_key_distributions_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_group_sk_dist_pair_epoch"
    ON "group_sender_key_distributions"("conversation_id", "sender_session_id", "recipient_session_id", "epoch", "key_id");

CREATE INDEX IF NOT EXISTS "idx_group_sk_dist_recipient"
    ON "group_sender_key_distributions"("conversation_id", "recipient_session_id", "epoch");
