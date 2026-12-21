-- Keep bonus redemption and bonus boosts on the shared root card while
-- recording every operation against the branch that handled it.
CREATE OR REPLACE FUNCTION public.redeem_customer_bonus(
  p_restaurant_id uuid,
  p_customer_id uuid,
  p_amount numeric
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
  v_goal integer;
  v_stored_bonus numeric(10,2);
  v_stored_carryover numeric(10,2);
  v_available numeric(10,2);
  v_remaining numeric(10,2);
  v_main_deduction numeric(10,2);
  v_carryover_deduction numeric(10,2);
  v_next_carryover numeric(10,2);
BEGIN
  IF p_amount IS NULL OR p_amount < 0 OR p_amount <> round(p_amount, 2) OR p_amount > 99999999.99 THEN
    RAISE EXCEPTION 'İstifadə ediləcək bonus məbləği düzgün deyil.';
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

  SELECT * INTO v_card FROM public.loyalty_cards
  WHERE restaurant_id = v_restaurant.id AND visitor_token = p_customer_id::text FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Müştəri kartı tapılmadı.'; END IF;

  v_goal := GREATEST(COALESCE(v_restaurant.stamp_goal, 5), 1);
  IF GREATEST(COALESCE(v_card.stamps_count, 0), 0) < v_goal THEN RAISE EXCEPTION 'Aktiv bonus yoxdur.'; END IF;
  v_stored_bonus := GREATEST(COALESCE(v_card.bonus_balance, 0), 0);
  IF v_card.reward_unlocked IS DISTINCT FROM true
     AND lower(COALESCE(v_restaurant.bonus_mode, 'fixed')) NOT IN ('percent', 'text') THEN
    v_stored_bonus := v_stored_bonus + GREATEST(COALESCE(v_restaurant.bonus_fixed_amount, 10), 0);
  END IF;
  v_stored_carryover := GREATEST(COALESCE(v_card.bonus_carryover, 0), 0);
  v_available := v_stored_bonus + v_stored_carryover;
  IF p_amount > v_available THEN RAISE EXCEPTION 'İstifadə ediləcək məbləğ bonus balansından çox ola bilməz.'; END IF;

  v_remaining := p_amount;
  v_main_deduction := LEAST(v_stored_bonus, v_remaining);
  v_remaining := v_remaining - v_main_deduction;
  v_carryover_deduction := LEAST(v_stored_carryover, v_remaining);
  v_next_carryover := (v_stored_carryover - v_carryover_deduction) + (v_stored_bonus - v_main_deduction);

  UPDATE public.loyalty_cards SET stamps_count = 0, reward_unlocked = false, total_spent = 0,
    bonus_balance = 0, bonus_carryover = v_next_carryover WHERE id = v_card.id RETURNING * INTO v_card;
  INSERT INTO public.card_transactions (restaurant_id, card_id, customer_id, visitor_token, action, tx_type, amount, bill_amount, bonus_delta, stamp_delta)
    VALUES (p_restaurant_id, v_card.id, p_customer_id, p_customer_id::text, 'redeem', 'redeem', 0, 0, -p_amount, 0);
  RETURN jsonb_build_object('card', to_jsonb(v_card), 'redeemed_amount', p_amount, 'bonus_balance', v_card.bonus_balance + v_card.bonus_carryover);
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_customer_bonus(uuid, uuid, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_customer_bonus(uuid, uuid, numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.apply_bonus_boost_balance_delta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_multiplier numeric(5,2);
  v_base numeric(10,2);
  v_branch public.restaurants%ROWTYPE;
  v_restaurant public.restaurants%ROWTYPE;
BEGIN
  IF NEW.tx_type = 'stamp_added' AND NEW.customer_id IS NOT NULL THEN
    SELECT multiplier INTO v_multiplier FROM public.bonus_boosts
    WHERE restaurant_id = NEW.restaurant_id AND customer_id = NEW.customer_id
      AND starts_at <= now() AND expires_at > now()
    ORDER BY multiplier DESC LIMIT 1;
    IF v_multiplier > 1 THEN
      SELECT * INTO v_branch FROM public.restaurants WHERE id = NEW.restaurant_id;
      IF v_branch.parent_restaurant_id IS NULL THEN
        v_restaurant := v_branch;
      ELSE
        SELECT * INTO v_restaurant FROM public.restaurants WHERE id = v_branch.parent_restaurant_id;
      END IF;
      IF lower(COALESCE(v_restaurant.bonus_mode, 'fixed')) = 'text' THEN
        v_base := 0;
      ELSIF lower(COALESCE(v_restaurant.bonus_mode, 'fixed')) = 'percent' THEN
        v_base := round(COALESCE(NEW.bill_amount, NEW.amount, 0) * GREATEST(COALESCE(v_restaurant.bonus_percent, 0), 0) / 100, 2);
      ELSIF COALESCE(NEW.stamp_delta, 0) = 1 AND
        (SELECT stamps_count FROM public.loyalty_cards WHERE id = NEW.card_id) >= GREATEST(COALESCE(v_restaurant.stamp_goal, 5), 1) THEN
        v_base := GREATEST(COALESCE(v_restaurant.bonus_fixed_amount, 0), 0);
      ELSE
        v_base := 0;
      END IF;
      UPDATE public.loyalty_cards SET bonus_balance = COALESCE(bonus_balance, 0) + NEW.bonus_delta - v_base WHERE id = NEW.card_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
