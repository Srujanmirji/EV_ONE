BEGIN;

-- CreateTable
CREATE TABLE "auth_spike_users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "auth_spike_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_spike_sessions" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "auth_spike_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_spike_accounts" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMPTZ(6),
    "refresh_token_expires_at" TIMESTAMPTZ(6),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "auth_spike_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_spike_verifications" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "auth_spike_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_spike_users_email_key" ON "auth_spike_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "auth_spike_sessions_token_key" ON "auth_spike_sessions"("token");

-- CreateIndex
CREATE INDEX "auth_spike_sessions_user_id_idx" ON "auth_spike_sessions"("user_id");

-- CreateIndex
CREATE INDEX "auth_spike_accounts_user_id_idx" ON "auth_spike_accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_spike_verifications_identifier_key" ON "auth_spike_verifications"("identifier");

-- AddForeignKey
ALTER TABLE "auth_spike_sessions" ADD CONSTRAINT "auth_spike_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_spike_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_spike_accounts" ADD CONSTRAINT "auth_spike_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_spike_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
