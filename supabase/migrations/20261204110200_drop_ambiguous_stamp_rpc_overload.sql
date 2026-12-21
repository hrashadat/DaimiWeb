-- Remove the legacy integer overload so PostgREST resolves the smallint RPC unambiguously.
DROP FUNCTION IF EXISTS public.apply_customer_stamp_transaction(uuid, uuid, numeric, integer);

NOTIFY pgrst, 'reload schema';
