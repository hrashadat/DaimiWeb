ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS is_paid boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS bonus_description text NOT NULL DEFAULT '';

ALTER TABLE public.restaurants
  DROP CONSTRAINT IF EXISTS restaurants_payment_status_check;
ALTER TABLE public.restaurants
  ADD CONSTRAINT restaurants_payment_status_check
  CHECK (payment_status IN ('active', 'inactive', 'suspended'));

COMMENT ON COLUMN public.restaurants.is_paid IS 'Whether the restaurant subscription is paid.';
COMMENT ON COLUMN public.restaurants.payment_status IS 'Service state: active, inactive, or suspended.';
COMMENT ON COLUMN public.restaurants.bonus_description IS 'Customer-facing bonus description.';
