CREATE TABLE public.school_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  author_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL DEFAULT public.current_user_id(),
  published_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX school_announcements_feed_idx ON public.school_announcements (school_id, published_at DESC, id DESC);
ALTER TABLE public.school_announcements ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.school_announcements TO authenticated;
GRANT INSERT (school_id, title, body) ON public.school_announcements TO authenticated;

CREATE POLICY announcements_read ON public.school_announcements FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.school_memberships m
    WHERE m.school_id = school_announcements.school_id AND m.user_id = public.current_user_id() AND m.is_active
  ));

CREATE POLICY announcements_publish ON public.school_announcements FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.school_memberships m
    WHERE m.school_id = school_announcements.school_id AND m.user_id = public.current_user_id() AND m.is_active
      AND m.role IN ('platform_admin', 'school_owner', 'school_admin')
  ));
