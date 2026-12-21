BEGIN;

ALTER TABLE public.restaurants
  DROP CONSTRAINT IF EXISTS restaurants_stamp_card_theme_check;

ALTER TABLE public.restaurants
  ADD CONSTRAINT restaurants_stamp_card_theme_check
  CHECK (stamp_card_theme IN (
    'amber', 'midnight', 'citrus', 'terracotta', 'forest', 'ocean', 'rose', 'plum',
    'sunset-ember', 'midnight-carbon', 'emerald-matcha', 'royal-cobalt',
    'berry-velvet', 'espresso-roast', 'ocean-teal', 'solar-amber',
    'slate-minimal', 'neon-violet'
  ));

COMMIT;
