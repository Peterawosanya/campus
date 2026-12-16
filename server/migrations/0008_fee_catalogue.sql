CREATE FUNCTION public.can_manage_fee_catalogue(p_school_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.school_memberships m
    JOIN public.schools s ON s.id = m.school_id AND s.is_active
    WHERE m.school_id = p_school_id AND m.user_id = public.current_user_id() AND m.is_active
      AND m.role IN ('platform_admin', 'school_owner', 'school_admin', 'bursar')
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_fee_catalogue(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_fee_catalogue(uuid) TO authenticated;

CREATE TABLE public.fee_catalogue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL CHECK (currency = 'NGN'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX fee_catalogue_school_name ON public.fee_catalogue (school_id, lower(name));
ALTER TABLE public.fee_catalogue ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.fee_catalogue TO authenticated;
CREATE POLICY fee_catalogue_read ON public.fee_catalogue FOR SELECT TO authenticated
  USING (public.can_manage_fee_catalogue(school_id));
CREATE POLICY fee_catalogue_add ON public.fee_catalogue FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_fee_catalogue(school_id));
