-- Make phone nullable on users and add unique email column for Email OTP auth
ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "users" ADD COLUMN "email" VARCHAR(255);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- Widen otp_challenges key column so both phone numbers and email:<address> keys fit
ALTER TABLE "otp_challenges" ALTER COLUMN "phone" TYPE VARCHAR(255);
