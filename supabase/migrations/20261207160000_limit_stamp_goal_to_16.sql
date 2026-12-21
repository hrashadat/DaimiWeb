BEGIN;

UPDATE public.restaurants
SET stamp_goal = CASE
  WHEN stamp_goal IS NULL OR stamp_goal < 1 THEN 1
  WHEN stamp_goal > 16 THEN 16
  ELSE stamp_goal
END;

ALTER TABLE public.restaurants
  DROP CONSTRAINT IF EXISTS restaurants_stamp_goal_limit_check;

ALTER TABLE public.restaurants
  ADD CONSTRAINT restaurants_stamp_goal_limit_check
  CHECK (stamp_goal BETWEEN 1 AND 16);

COMMIT;
