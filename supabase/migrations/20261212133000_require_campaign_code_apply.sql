CREATE OR REPLACE FUNCTION public.apply_bonus_boost_to_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_multiplier numeric(5,2);
BEGIN
  IF NEW.tx_type = 'stamp_added' AND NEW.customer_id IS NOT NULL AND COALESCE(NEW.bonus_delta, 0) > 0 THEN
    SELECT boost.multiplier INTO v_multiplier
    FROM public.bonus_boosts AS boost
    JOIN public.campaign_logs AS campaign
      ON campaign.campaign_id = boost.campaign_id
      AND campaign.restaurant_id = boost.restaurant_id
      AND campaign.customer_id = boost.customer_id
    WHERE boost.restaurant_id = NEW.restaurant_id
      AND boost.customer_id = NEW.customer_id
      AND boost.starts_at <= now()
      AND boost.expires_at > now()
      AND campaign.status = 'active'
    ORDER BY boost.multiplier DESC
    LIMIT 1;
    IF v_multiplier > 1 THEN
      NEW.bonus_delta := round(NEW.bonus_delta * v_multiplier, 2);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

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
    SELECT boost.multiplier INTO v_multiplier
    FROM public.bonus_boosts AS boost
    JOIN public.campaign_logs AS campaign
      ON campaign.campaign_id = boost.campaign_id
      AND campaign.restaurant_id = boost.restaurant_id
      AND campaign.customer_id = boost.customer_id
    WHERE boost.restaurant_id = NEW.restaurant_id
      AND boost.customer_id = NEW.customer_id
      AND boost.starts_at <= now()
      AND boost.expires_at > now()
      AND campaign.status = 'active'
    ORDER BY boost.multiplier DESC
    LIMIT 1;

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
      UPDATE public.loyalty_cards
      SET bonus_balance = COALESCE(bonus_balance, 0) + NEW.bonus_delta - v_base
      WHERE id = NEW.card_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
