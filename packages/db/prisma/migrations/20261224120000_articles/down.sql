-- No BEGIN/COMMIT: migrate-rollback.mjs runs this and the history delete in one transaction.
-- Never erases used editorial or audit evidence.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM articles) OR
 EXISTS (SELECT 1 FROM audit_events WHERE action::text LIKE 'ARTICLE\_%') THEN
  RAISE EXCEPTION 'Editorial evidence exists; use a forward repair';
 END IF;
END $$;
DROP TABLE article_revisions;
DROP TABLE articles;
DROP FUNCTION refuse_published_article_edit();
DROP TYPE "ArticleRevisionAction";
DROP TYPE "ArticleStatus";
-- Rebuilds AuditAction from the values actually present, so labels added by
-- other migrations survive this rollback.
ALTER TABLE audit_events ALTER COLUMN action DROP DEFAULT;
ALTER TYPE "AuditAction" RENAME TO "AuditAction_articles";
DO $$ BEGIN
 EXECUTE (
  SELECT format('CREATE TYPE "AuditAction" AS ENUM (%s)', string_agg(quote_literal(enumlabel), ',' ORDER BY enumsortorder))
  FROM pg_enum
  WHERE enumtypid = '"AuditAction_articles"'::regtype AND enumlabel NOT LIKE 'ARTICLE\_%'
 );
END $$;
ALTER TABLE audit_events ALTER COLUMN action TYPE "AuditAction" USING action::text::"AuditAction";
ALTER TABLE audit_events ALTER COLUMN action SET DEFAULT 'ACCESS_CHECK'::"AuditAction";
DROP TYPE "AuditAction_articles";
