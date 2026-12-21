ALTER TABLE public.campaign_logs
  ADD COLUMN IF NOT EXISTS offer_code text;

CREATE INDEX IF NOT EXISTS campaign_logs_restaurant_offer_code_idx
  ON public.campaign_logs (restaurant_id, offer_code, expires_at)
  WHERE offer_code IS NOT NULL;
