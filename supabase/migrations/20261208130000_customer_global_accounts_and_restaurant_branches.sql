BEGIN;

-- Accounts may be created before a customer joins any restaurant.
ALTER TABLE public.customers
  ALTER COLUMN restaurant_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS customers_global_phone_uidx
  ON public.customers (phone)
  WHERE restaurant_id IS NULL;

-- A branch points to its root restaurant. Loyalty cards stay owned by the root.
ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS parent_restaurant_id uuid
  REFERENCES public.restaurants(id)
  ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS restaurants_parent_restaurant_id_idx
  ON public.restaurants (parent_restaurant_id);

COMMIT;

-- Apply the latest stamp transaction behavior to branches: branch staff still
-- authenticate against the branch, but the card and reward settings are shared
-- with the root restaurant. Ledger rows keep the branch ID for reporting.
CREATE OR REPLACE FUNCTION public.apply_customer_stamp_transaction(
  p_restaurant_id uuid,
  p_customer_id uuid,
  p_amount numeric,
  p_stamp_delta smallint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch public.restaurants%ROWTYPE;
  v_restaurant public.restaurants%ROWTYPE;
  v_card public.loyalty_cards%ROWTYPE;
  v_last_stamp public.card_transactions%ROWTYPE;
  v_current_stamps integer;
  v_next_stamps integer;
  v_goal integer;
  v_delta smallint;
  v_bonus_delta numeric(10, 2) := 0;
  v_reversed_bonus numeric(10, 2) := 0;
  v_reversed_amount numeric(10, 2) := 0;
  v_remaining_reversal numeric(10, 2) := 0;
  v_main_deduction numeric(10, 2) := 0;
  v_carryover_deduction numeric(10, 2) := 0;
  v_next_bonus numeric(10, 2);
  v_next_carryover numeric(10, 2);
  v_next_spent numeric(10, 2);
BEGIN
  IF p_stamp_delta IS NULL OR p_stamp_delta NOT IN (-1, 1) THEN
    RAISE EXCEPTION 'Möhür əməliyyatı etibarsızdır.';
  END IF;
  IF p_stamp_delta = 1 THEN
    IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) OR p_amount > 99999999.99 THEN
      RAISE EXCEPTION 'Düzgün hesab məbləği daxil edin.';
    END IF;
  ELSE
    p_amount := 0;
  END IF;

  SELECT * INTO v_branch FROM public.restaurants
  WHERE id = p_restaurant_id AND is_active = true FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restoran tapılmadı.'; END IF;

  IF v_branch.parent_restaurant_id IS NULL THEN
    v_restaurant := v_branch;
  ELSE
    SELECT * INTO v_restaurant FROM public.restaurants
    WHERE id = v_branch.parent_restaurant_id AND is_active = true FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Restoran tapılmadı.'; END IF;
  END IF;

  PERFORM 1 FROM public.customers WHERE id = p_customer_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Müştəri tapılmadı.'; END IF;

  SELECT * INTO v_card FROM public.loyalty_cards
  WHERE restaurant_id = v_restaurant.id AND visitor_token = p_customer_id::text
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Müştəri kartı tapılmadı.'; END IF;

  v_current_stamps := GREATEST(COALESCE(v_card.stamps_count, 0), 0);
  v_goal := GREATEST(COALESCE(v_restaurant.stamp_goal, 5), 1);
  IF p_stamp_delta = -1 AND v_current_stamps = 0 THEN
    RAISE EXCEPTION 'Möhür silmək üçün kartda möhür yoxdur.';
  END IF;
  v_delta := CASE WHEN p_stamp_delta = -1 THEN -1 WHEN v_current_stamps < v_goal THEN 1 ELSE 0 END;
  v_next_stamps := v_current_stamps + v_delta;
  v_next_spent := GREATEST(COALESCE(v_card.total_spent, 0), 0);
  v_next_bonus := GREATEST(COALESCE(v_card.bonus_balance, 0), 0);
  v_next_carryover := GREATEST(COALESCE(v_card.bonus_carryover, 0), 0);

  IF p_stamp_delta = 1 THEN
    v_next_spent := v_next_spent + p_amount;
    IF lower(COALESCE(v_restaurant.bonus_mode, 'fixed')) = 'text' THEN
      v_bonus_delta := 0;
    ELSIF lower(COALESCE(v_restaurant.bonus_mode, 'fixed')) = 'percent' THEN
      v_bonus_delta := round(p_amount * GREATEST(COALESCE(v_restaurant.bonus_percent, 0), 0) / 100, 2);
    ELSIF v_delta = 1 AND v_next_stamps >= v_goal THEN
      v_bonus_delta := GREATEST(COALESCE(v_restaurant.bonus_fixed_amount, 0), 0);
    END IF;
    v_next_bonus := v_next_bonus + v_bonus_delta;
  ELSE
    SELECT tx.* INTO v_last_stamp FROM public.card_transactions tx
    WHERE tx.card_id = v_card.id AND tx.tx_type = 'stamp_added' AND tx.stamp_delta = 1
      AND NOT EXISTS (SELECT 1 FROM public.card_transactions reversal WHERE reversal.reverses_transaction_id = tx.id)
    ORDER BY tx.created_at DESC, tx.id DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Geri alınacaq əməliyyat tapılmadı.'; END IF;
    v_reversed_amount := GREATEST(COALESCE(v_last_stamp.bill_amount, v_last_stamp.amount, 0), 0);
    v_next_spent := GREATEST(v_next_spent - v_reversed_amount, 0);
    v_remaining_reversal := GREATEST(COALESCE(v_last_stamp.bonus_delta, 0), 0);
    v_main_deduction := LEAST(v_next_bonus, v_remaining_reversal);
    v_remaining_reversal := v_remaining_reversal - v_main_deduction;
    v_carryover_deduction := LEAST(v_next_carryover, v_remaining_reversal);
    v_reversed_bonus := v_main_deduction + v_carryover_deduction;
    v_next_bonus := v_next_bonus - v_main_deduction;
    v_next_carryover := v_next_carryover - v_carryover_deduction;
  END IF;

  IF p_stamp_delta = 1 THEN
    INSERT INTO public.card_transactions (restaurant_id, card_id, customer_id, visitor_token, action, tx_type, amount, bill_amount, bonus_delta, stamp_delta)
    VALUES (p_restaurant_id, v_card.id, p_customer_id, p_customer_id::text, 'stamp_added', 'stamp_added', p_amount, p_amount, v_bonus_delta, v_delta);
  ELSE
    INSERT INTO public.card_transactions (restaurant_id, card_id, customer_id, visitor_token, action, tx_type, amount, bill_amount, bonus_delta, stamp_delta, reverses_transaction_id)
    VALUES (p_restaurant_id, v_card.id, p_customer_id, p_customer_id::text, 'stamp_removed', 'stamp_removed', -v_reversed_amount, -v_reversed_amount, -v_reversed_bonus, -1, v_last_stamp.id);
  END IF;

  UPDATE public.loyalty_cards SET stamps_count = v_next_stamps, reward_unlocked = (v_next_stamps >= v_goal),
    total_spent = v_next_spent, bonus_balance = v_next_bonus, bonus_carryover = v_next_carryover,
    last_stamped_at = CASE WHEN p_stamp_delta = 1 THEN now() ELSE last_stamped_at END
  WHERE id = v_card.id RETURNING * INTO v_card;

  RETURN jsonb_build_object('card', to_jsonb(v_card), 'stamp_delta', v_delta,
    'amount_delta', CASE WHEN p_stamp_delta = 1 THEN p_amount ELSE -v_reversed_amount END,
    'bonus_delta', CASE WHEN p_stamp_delta = 1 THEN v_bonus_delta ELSE -v_reversed_bonus END);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_customer_stamp_transaction(uuid, uuid, numeric, smallint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_customer_stamp_transaction(uuid, uuid, numeric, smallint) TO service_role;
NOTIFY pgrst, 'reload schema';
