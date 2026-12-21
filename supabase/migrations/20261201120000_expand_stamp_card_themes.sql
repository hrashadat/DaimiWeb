BEGIN;

ALTER TABLE public.restaurants
  DROP CONSTRAINT IF EXISTS restaurants_stamp_card_theme_check,
  DROP CONSTRAINT IF EXISTS restaurants_qr_section_color_check,
  DROP COLUMN IF EXISTS qr_section_color;

ALTER TABLE public.restaurants
  ADD CONSTRAINT restaurants_stamp_card_theme_check
  CHECK (stamp_card_theme IN (
    'amber', 'midnight', 'citrus', 'terracotta',
    'forest', 'ocean', 'rose', 'plum'
  ));

COMMIT;
