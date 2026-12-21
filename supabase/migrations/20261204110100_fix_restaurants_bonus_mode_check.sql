-- Align the production bonus-mode constraint with modes supported by the app.
-- Older installs may have a stale check/default that rejects new restaurants.
ALTER TABLE public.restaurants
  DROP CONSTRAINT IF EXISTS restaurants_bonus_mode_check;

UPDATE public.restaurants
SET bonus_mode = CASE
  WHEN lower(COALESCE(bonus_mode, 'fixed')) IN ('fixed', 'percent', 'text')
    THEN lower(COALESCE(bonus_mode, 'fixed'))
  ELSE 'fixed'
END;

ALTER TABLE public.restaurants
  ALTER COLUMN bonus_mode SET DEFAULT 'fixed';

ALTER TABLE public.restaurants
  ADD CONSTRAINT restaurants_bonus_mode_check
  CHECK (bonus_mode IN ('fixed', 'percent', 'text'));
