CREATE TABLE public.platform_operators (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.platform_operators FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.can_open_platform_console()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.platform_operators o
    JOIN public.users u ON u.id = o.user_id AND u.is_active
    WHERE o.user_id = public.current_user_id()
  );
$$;

CREATE FUNCTION public.platform_school_directory(p_search text, p_offset integer, p_limit integer)
RETURNS TABLE (id uuid, name text, school_type text, active boolean, registered_at timestamptz, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id, s.name, s.type::text, s.is_active, s.created_at, count(*) OVER ()
  FROM public.schools s
  LEFT JOIN public.users creator ON creator.id = s.created_by
  JOIN public.users operator ON operator.id = public.current_user_id()
  WHERE public.can_open_platform_console()
    AND coalesce(creator.is_demo, false) = operator.is_demo
    AND (p_search = '' OR strpos(lower(s.name), lower(p_search)) > 0)
  ORDER BY lower(s.name), s.id
  OFFSET greatest(p_offset, 0) LIMIT least(greatest(p_limit, 1), 100);
$$;

REVOKE ALL ON FUNCTION public.can_open_platform_console() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.platform_school_directory(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_open_platform_console(), public.platform_school_directory(text, integer, integer) TO authenticated;
