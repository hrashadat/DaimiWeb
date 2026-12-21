CREATE TABLE IF NOT EXISTS public.campaign_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  campaign_id uuid,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  channel text NOT NULL DEFAULT 'manual',
  message text NOT NULL,
  status text NOT NULL DEFAULT 'prepared',
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.campaign_logs
  ADD COLUMN IF NOT EXISTS campaign_id uuid,
  ADD COLUMN IF NOT EXISTS message text,
  ADD COLUMN IF NOT EXISTS offer_type text,
  ADD COLUMN IF NOT EXISTS offer_name text,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

ALTER TABLE public.campaign_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_logs TO service_role;

CREATE INDEX IF NOT EXISTS campaign_logs_campaign_id_idx
  ON public.campaign_logs (campaign_id);

NOTIFY pgrst, 'reload schema';
