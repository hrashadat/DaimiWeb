ALTER TABLE public.restaurants
  ADD COLUMN IF NOT EXISTS stamp_card_theme text NOT NULL DEFAULT 'amber',
  ADD COLUMN IF NOT EXISTS qr_section_color text NOT NULL DEFAULT '#fffdfa';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'restaurants_stamp_card_theme_check'
  ) THEN
    ALTER TABLE public.restaurants
      ADD CONSTRAINT restaurants_stamp_card_theme_check
      CHECK (stamp_card_theme IN ('amber', 'midnight', 'citrus', 'terracotta', 'forest'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'restaurants_qr_section_color_check'
  ) THEN
    ALTER TABLE public.restaurants
      ADD CONSTRAINT restaurants_qr_section_color_check
      CHECK (qr_section_color ~ '^#[0-9A-Fa-f]{6}$');
  END IF;
END $$;
