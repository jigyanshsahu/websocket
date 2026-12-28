-- Push notification subscriptions (Web Push VAPID, Expo Push, FCM, APNs)

CREATE TABLE IF NOT EXISTS "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "session_id" UUID,
    "platform" VARCHAR(16) NOT NULL,
    "provider" VARCHAR(24) NOT NULL,
    "token" TEXT NOT NULL,
    "subscription_json" JSONB,
    "device_label" VARCHAR(120) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "push_subscriptions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "user_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_push_sub_user_provider_token"
    ON "push_subscriptions"("user_id", "provider", "token");

CREATE INDEX IF NOT EXISTS "idx_push_sub_user_active"
    ON "push_subscriptions"("user_id", "revoked_at");
