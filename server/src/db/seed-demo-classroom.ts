import type { PoolClient } from 'pg';
import { setUserContext } from './index.js';

const sectionId = 'c0000000-0000-4000-8002-000000000010';
const sessionId = 'c0000000-0000-4000-8002-000000000011';
const classId = 'c0000000-0000-4000-8002-000000000012';
const staffId = 'c0000000-0000-4000-8002-000000000013';

export async function seedDemoClassroom(client: PoolClient, schoolId: string, ownerId: string, teacherId: string) {
  const existing = await client.query('SELECT 1 FROM public.class_sections WHERE id = $1 AND school_id = $2', [sectionId, schoolId]);
  if (existing.rowCount) return;
  await client.query(
    "INSERT INTO public.academic_sessions (id, school_id, name, starts_on, ends_on) VALUES ($1, $2, 'Cedarfield demo session', '2026-09-01', '2027-07-31')",
    [sessionId, schoolId],
  );
  const { rows } = await client.query<{ id: string }>(
    "SELECT id FROM public.grade_levels WHERE school_id = $1 AND is_active ORDER BY (name = 'Primary 4') DESC, sort_order LIMIT 1",
    [schoolId],
  );
  const staff = await client.query<{ id: string }>(
    "SELECT id FROM public.staff_profiles WHERE school_id = $1 AND user_id = $2 AND status = 'active' ORDER BY id LIMIT 1",
    [schoolId, teacherId],
  );
  const teacherProfile = staff.rows[0]?.id ?? staffId;
  if (!staff.rowCount) await client.query(
    "INSERT INTO public.staff_profiles (id, school_id, user_id, employee_id, full_name) VALUES ($1, $2, $3, 'DEMO-TEACHER', 'Teacher Cedarfield')",
    [staffId, schoolId, teacherId],
  );
  await client.query(
    "INSERT INTO public.classes (id, school_id, academic_session_id, grade_level_id, name) VALUES ($1, $2, $3, $4, 'Primary 4')",
    [classId, schoolId, sessionId, rows[0].id],
  );
  await client.query(
    "INSERT INTO public.class_sections (id, school_id, class_id, academic_session_id, name, classroom, class_teacher_id) VALUES ($1, $2, $3, $4, 'A', 'Room 4', $5)",
    [sectionId, schoolId, classId, sessionId, teacherProfile],
  );
  await client.query(
    'INSERT INTO public.teacher_assignments (school_id, staff_profile_id, class_section_id) VALUES ($1, $2, $3)',
    [schoolId, teacherProfile, sectionId],
  );

  await setUserContext(client, ownerId);
  for (const [index, name] of ['Ari', 'Robin', 'Sam', 'Jamie', 'Alex'].entries()) {
    await client.query('SELECT public.register_student($1, $2::jsonb, $3::jsonb)', [
      schoolId,
      JSON.stringify({ first_name: name, last_name: 'Sample', date_of_birth: '2016-01-01', gender: 'other', academic_session_id: sessionId, class_section_id: sectionId }),
      JSON.stringify([{ full_name: 'Demo Guardian ' + (index + 1), phone: '0000000000' + (index + 1), is_primary: true }]),
    ]);
  }

  const enrollments = await client.query<{ id: string }>(
    'SELECT id FROM public.enrollments WHERE school_id = $1 AND class_section_id = $2 ORDER BY created_at, id LIMIT 4',
    [schoolId, sectionId],
  );
  const seats = enrollments.rows.map((pupil, index) => ({ row: Math.floor(index / 3), column: index % 3, enrollmentId: pupil.id }));
  await client.query(
    'INSERT INTO public.classroom_maps (school_id, class_section_id, row_count, column_count, seats, revision) VALUES ($1, $2, 3, 4, $3, 1)',
    [schoolId, sectionId, JSON.stringify(seats)],
  );
}
