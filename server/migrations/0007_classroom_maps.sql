CREATE FUNCTION public.can_open_classroom_map(p_school uuid, p_section uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_sections cs
    JOIN public.schools s ON s.id = cs.school_id AND s.is_active
    WHERE cs.school_id = p_school AND cs.id = p_section AND cs.status = 'active'
      AND public.is_school_member(p_school)
      AND (public.can_manage_academics(p_school) OR (
        public.has_school_role(p_school, 'teacher') AND EXISTS (
          SELECT 1 FROM public.staff_profiles sp
          WHERE sp.school_id = p_school AND sp.user_id = public.current_user_id()
            AND sp.status = 'active'
            AND (cs.class_teacher_id = sp.id OR EXISTS (
              SELECT 1 FROM public.teacher_assignments ta
              WHERE ta.school_id = p_school AND ta.class_section_id = p_section AND ta.staff_profile_id = sp.id
            ))
        )
      ))
  );
$$;

REVOKE ALL ON FUNCTION public.can_open_classroom_map(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_open_classroom_map(uuid, uuid) TO authenticated;

-- A section already belongs to exactly one school and academic session.
CREATE TABLE public.classroom_maps (
  school_id uuid NOT NULL,
  class_section_id uuid NOT NULL,
  row_count integer NOT NULL CHECK (row_count BETWEEN 1 AND 12),
  column_count integer NOT NULL CHECK (column_count BETWEEN 1 AND 10),
  seats jsonb NOT NULL CHECK (jsonb_typeof(seats) = 'array' AND jsonb_array_length(seats) <= row_count * column_count),
  revision integer NOT NULL CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, class_section_id),
  FOREIGN KEY (school_id, class_section_id) REFERENCES public.class_sections(school_id, id) ON DELETE CASCADE
);

ALTER TABLE public.classroom_maps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.classroom_maps FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.classroom_maps TO authenticated;

CREATE POLICY classroom_maps_access ON public.classroom_maps TO authenticated
USING (public.can_open_classroom_map(school_id, class_section_id))
WITH CHECK (public.can_open_classroom_map(school_id, class_section_id));

CREATE INDEX attendance_records_classroom_latest
  ON public.attendance_records (school_id, enrollment_id, attendance_date DESC);
