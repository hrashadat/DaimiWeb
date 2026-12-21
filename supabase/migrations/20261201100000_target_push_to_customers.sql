ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS push_subscriptions_customer_id_idx
  ON public.push_subscriptions (restaurant_id, customer_id);
