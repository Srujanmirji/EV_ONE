-- One line per fact that a restore must reproduce. Used by backup.sh (on the
-- dumped snapshot) and restore-verify.sh (on the restored copy).
SELECT line FROM (
  SELECT format('rows %s %s', table_name,
    (xpath('/row/c/text()', query_to_xml(
      format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]) AS line
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  UNION ALL
  SELECT format('migration %s %s', migration_name,
    CASE WHEN finished_at IS NULL THEN 'unfinished' ELSE 'applied' END)
  FROM public._prisma_migrations WHERE rolled_back_at IS NULL
  UNION ALL
  SELECT format('constraints %s', count(*)) FROM pg_constraint
  WHERE connamespace = 'public'::regnamespace
  UNION ALL
  SELECT format('indexes %s', count(*)) FROM pg_indexes WHERE schemaname = 'public'
  UNION ALL
  SELECT format('triggers %s', count(*)) FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal
) facts ORDER BY line COLLATE "C";
