-- Категории активов (ликвидность, инвестиции, …) и привязка активов к категории.

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS category_slug text,
  ADD COLUMN IF NOT EXISTS description text;

ALTER TABLE public.assets DROP CONSTRAINT IF EXISTS assets_kind_check;

ALTER TABLE public.assets
  ADD CONSTRAINT assets_category_slug_check CHECK (
    category_slug IS NULL
    OR category_slug IN (
      'liquidity',
      'investments',
      'real_estate',
      'transport',
      'alternative'
    )
  );

-- Старые kind → category_slug
UPDATE public.assets
SET category_slug = CASE kind
  WHEN 'securities' THEN 'investments'
  WHEN 'real_estate' THEN 'real_estate'
  WHEN 'vehicle' THEN 'transport'
  WHEN 'other' THEN 'alternative'
  ELSE 'alternative'
END
WHERE category_slug IS NULL;

COMMENT ON COLUMN public.assets.category_slug IS 'Категория актива: liquidity, investments, real_estate, transport, alternative';
COMMENT ON COLUMN public.assets.kind IS 'Подтип/метка актива внутри категории (произвольный текст)';
COMMENT ON TABLE public.assets IS 'Активы пользователя; группируются по category_slug';

CREATE TABLE IF NOT EXISTS public.asset_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  slug text NOT NULL,
  title text NOT NULL,
  color text NOT NULL DEFAULT '#22d3ee',
  sort_order int NOT NULL DEFAULT 0,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS asset_categories_user_idx ON public.asset_categories (user_id);
