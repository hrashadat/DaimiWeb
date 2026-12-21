-- Apply in Supabase SQL Editor after the existing migrations.
-- The application accesses the database only through Netlify Functions using
-- service_role. Therefore public/anon/authenticated get no direct table access;
-- RLS remains enabled as defense in depth and server-side RPCs stay callable.
DO $security$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT schemaname, tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', item.schemaname, item.tablename);
    EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM PUBLIC, anon, authenticated', item.schemaname, item.tablename);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO service_role', item.schemaname, item.tablename);
  END LOOP;

  FOR item IN
    SELECT sequence_schema, sequence_name
    FROM information_schema.sequences
    WHERE sequence_schema = 'public'
  LOOP
    EXECUTE format('REVOKE ALL ON SEQUENCE %I.%I FROM PUBLIC, anon, authenticated', item.sequence_schema, item.sequence_name);
    EXECUTE format('GRANT USAGE, SELECT, UPDATE ON SEQUENCE %I.%I TO service_role', item.sequence_schema, item.sequence_name);
  END LOOP;

  FOR item IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', item.signature);
  END LOOP;
END
$security$;

GRANT USAGE ON SCHEMA public TO service_role;
DO $rpc_grants$
BEGIN
  IF to_regprocedure('public.apply_customer_stamp_transaction(uuid,uuid,numeric,smallint)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.apply_customer_stamp_transaction(uuid, uuid, numeric, smallint) TO service_role;
  ELSE
    RAISE NOTICE 'apply_customer_stamp_transaction is absent; apply the loyalty RPC migrations before using cashier stamp operations.';
  END IF;
  IF to_regprocedure('public.redeem_customer_bonus(uuid,uuid,numeric)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.redeem_customer_bonus(uuid, uuid, numeric) TO service_role;
  ELSE
    RAISE NOTICE 'redeem_customer_bonus is absent; apply the loyalty RPC migrations before using bonus redemption.';
  END IF;
  IF to_regprocedure('public.consume_public_rate_limit(text,integer,integer)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.consume_public_rate_limit(text, integer, integer) TO service_role;
  ELSE
    RAISE NOTICE 'consume_public_rate_limit is absent; the Netlify API limiter will use its local fallback.';
  END IF;
END
$rpc_grants$;

-- No anon/authenticated policies are created intentionally. With RLS enabled
-- and privileges revoked, direct public reads/writes fail closed. Netlify's
-- service_role operations and SECURITY DEFINER RPCs continue to function.
