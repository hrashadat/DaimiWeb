ALTER TABLE public.campaign_logs
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'prepared';

NOTIFY pgrst, 'reload schema';
