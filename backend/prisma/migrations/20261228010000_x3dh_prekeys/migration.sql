-- X3DH identity signing keys, signed prekeys, and one-time prekeys

ALTER TABLE "device_keys"
    ADD COLUMN IF NOT EXISTS "identity_sign_key" TEXT,
    ADD COLUMN IF NOT EXISTS "signed_pre_key_id" INTEGER,
    ADD COLUMN IF NOT EXISTS "signed_pre_key_pub" TEXT,
    ADD COLUMN IF NOT EXISTS "signed_pre_key_sig" TEXT,
    ADD COLUMN IF NOT EXISTS "pre_keys_updated_at" TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS "one_time_pre_keys" (
    "id" UUID NOT NULL,
    "device_key_id" UUID NOT NULL,
    "key_id" INTEGER NOT NULL,
    "public_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "used_at" TIMESTAMPTZ,

    CONSTRAINT "one_time_pre_keys_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "one_time_pre_keys_device_key_id_fkey" FOREIGN KEY ("device_key_id") REFERENCES "device_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_one_time_prekey_device_key_id"
    ON "one_time_pre_keys"("device_key_id", "key_id");

CREATE INDEX IF NOT EXISTS "idx_one_time_prekeys_available"
    ON "one_time_pre_keys"("device_key_id", "used_at");
