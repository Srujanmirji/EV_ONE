BEGIN;
-- CreateEnum
CREATE TYPE "ArticleStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'REJECTED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ArticleRevisionAction" AS ENUM ('SAVE', 'SUBMIT', 'APPROVE', 'REJECT', 'UNPUBLISH');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'ARTICLE_READ';
ALTER TYPE "AuditAction" ADD VALUE 'ARTICLE_WRITE';
ALTER TYPE "AuditAction" ADD VALUE 'ARTICLE_SUBMIT';
ALTER TYPE "AuditAction" ADD VALUE 'ARTICLE_REVIEW';

-- CreateTable
CREATE TABLE "articles" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "document" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "ArticleStatus" NOT NULL DEFAULT 'DRAFT',
    "is_demo" BOOLEAN NOT NULL DEFAULT true,
    "review_reason" VARCHAR(500),
    "reviewer_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "article_revisions" (
    "article_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "action" "ArticleRevisionAction" NOT NULL,
    "editor_id" UUID NOT NULL,
    "reason" VARCHAR(500),
    "document" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "article_revisions_pkey" PRIMARY KEY ("article_id","version")
);

-- CreateIndex
CREATE UNIQUE INDEX "articles_slug_key" ON "articles"("slug");

-- CreateIndex
CREATE INDEX "articles_owner_id_id_idx" ON "articles"("owner_id", "id");

-- CreateIndex
CREATE INDEX "articles_reviewer_id_idx" ON "articles"("reviewer_id");

-- CreateIndex
CREATE INDEX "articles_status_published_at_id_idx" ON "articles"("status", "published_at", "id");

-- CreateIndex
CREATE INDEX "article_revisions_editor_id_idx" ON "article_revisions"("editor_id");

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "articles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_editor_id_fkey" FOREIGN KEY ("editor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE articles ADD CONSTRAINT articles_state CHECK (
 version > 0 AND jsonb_typeof(document) = 'object' AND document->>'slug' = slug AND
 ((status IN ('DRAFT','IN_REVIEW') AND reviewer_id IS NULL AND reviewed_at IS NULL AND review_reason IS NULL AND published_at IS NULL) OR
 (status = 'REJECTED' AND reviewer_id IS NOT NULL AND reviewer_id <> owner_id AND reviewed_at IS NOT NULL AND review_reason IS NOT NULL AND length(btrim(review_reason)) >= 10 AND published_at IS NULL) OR
 (status = 'PUBLISHED' AND reviewer_id IS NOT NULL AND reviewer_id <> owner_id AND reviewed_at IS NOT NULL AND published_at IS NOT NULL AND review_reason IS NULL AND jsonb_array_length(document->'citations') > 0))
);
-- A published article must be unpublished before its text can change.
CREATE FUNCTION refuse_published_article_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status = 'PUBLISHED' AND (TG_OP = 'DELETE' OR NEW.document IS DISTINCT FROM OLD.document) THEN
  RAISE EXCEPTION 'Published articles are immutable' USING ERRCODE = '42501';
 END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER articles_published_immutable BEFORE UPDATE OR DELETE ON articles
FOR EACH ROW EXECUTE FUNCTION refuse_published_article_edit();
CREATE TRIGGER article_revisions_immutable BEFORE UPDATE OR DELETE ON article_revisions
FOR EACH ROW EXECUTE FUNCTION refuse_audit_mutation();
CREATE TRIGGER article_revisions_no_truncate BEFORE TRUNCATE ON article_revisions
FOR EACH STATEMENT EXECUTE FUNCTION refuse_audit_mutation();
COMMIT;
