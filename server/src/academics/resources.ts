interface Resource {
  fields: string;
  insert?: string;
  conflict?: string;
  deletable?: boolean;
  studentJoin?: boolean;
  managerFields?: string;
  editable?: boolean;
}

export const resources: Record<string, Resource> = {
  academic_sessions: { fields: 'id name starts_on ends_on is_current', insert: 'name starts_on ends_on is_current' },
  academic_terms: { fields: 'id name academic_session_id starts_on ends_on', insert: 'name academic_session_id starts_on ends_on' },
  grade_levels: { fields: 'id name academic_level sort_order is_active', insert: 'name academic_level sort_order' },
  classes: { fields: 'id name grade_level_id academic_session_id campus_id status', insert: 'name grade_level_id academic_session_id campus_id status' },
  class_sections: { fields: 'id name class_id academic_session_id classroom capacity status', insert: 'name class_id academic_session_id classroom capacity status class_teacher_id' },
  class_subjects: { fields: 'class_id subject_id', insert: 'class_id subject_id' },
  campuses: { fields: 'id name is_active' },
  subjects: { fields: 'id name code academic_level description is_active', insert: 'name code academic_level description is_active' },
  students: { fields: 'id student_id first_name last_name status' },
  enrollments: { fields: 'id student_id academic_session_id class_id class_section_id enrolment_date status created_at', studentJoin: true },
  staff_profiles: {
    fields: 'id full_name status',
    managerFields: 'user_id employee_id email phone department_id job_title employment_type joined_on qualifications teaching_experience date_of_birth address',
    insert: 'user_id employee_id full_name email phone department_id job_title employment_type joined_on status qualifications teaching_experience date_of_birth address designation department',
    editable: true,
  },
  departments: { fields: 'id name is_active', insert: 'name description' },
  teacher_assignments: { fields: 'id staff_profile_id class_section_id subject_id', insert: 'staff_profile_id class_section_id subject_id', deletable: true },
  user_profiles: { fields: '', managerFields: 'id first_name last_name email' },
  attendance_records: { fields: 'id student_id attendance_date status remarks enrollment_id term_id', studentJoin: true },
  staff_attendance: { fields: 'staff_profile_id status remarks attendance_date' },
  academic_notifications: { fields: 'id student_id message notification_type created_at read_at' },
  assessment_types: { fields: 'id name is_active', insert: 'name' },
  assessments: { fields: 'id name term_id academic_session_id class_section_id subject_id assessment_type_id max_score weighting status created_at',
    insert: 'name term_id academic_session_id class_section_id subject_id assessment_type_id max_score weighting starts_on ends_on' },
  assessment_scores: { fields: 'student_id score status assessment_id' },
  term_results: { fields: 'id student_id academic_session_id term_id class_section_id subject_id grading_scheme_id weighted_score grade status updated_at' },
  grading_schemes: { fields: 'id name pass_mark is_default', insert: 'name pass_mark' },
  grading_bands: { fields: '', insert: 'grading_scheme_id grade minimum_score maximum_score remark' },
  report_card_comments: { fields: 'id student_id term_id comment_type comment', insert: 'student_id term_id comment_type comment author_user_id', conflict: 'school_id student_id term_id comment_type' },
  report_card_components: { fields: 'id result_id assessment_id score max_score weighting weighted_points' },
  school_classrooms: { fields: 'id name is_active', insert: 'name capacity' },
  timetable_periods: { fields: 'id name starts_at ends_at is_break sort_order', insert: 'name starts_at ends_at is_break sort_order' },
  timetable_entries: { fields: 'id term_id class_section_id subject_id teacher_profile_id classroom_id day_of_week starts_at ends_at',
    insert: 'academic_session_id term_id class_section_id subject_id teacher_profile_id classroom_id day_of_week starts_at ends_at', deletable: true },
  school_days: { fields: 'day_of_week is_school_day', insert: 'day_of_week is_school_day', conflict: 'school_id day_of_week' },
  school_holidays: { fields: 'id name starts_on ends_on', insert: 'name starts_on ends_on', deletable: true },
};

export const actions: Record<string, string> = {
  save_attendance: 'p_school_id p_class_section_id p_term_id p_date p_records',
  save_staff_attendance: 'p_school_id p_date p_records',
  mark_academic_notification_read: 'p_notification_id',
  save_assessment_scores: 'p_assessment_id p_scores p_submit',
  review_assessment_scores: 'p_assessment_id p_approve',
  compute_term_results: 'p_school_id p_term_id p_class_section_id p_grading_scheme_id',
  transition_term_results: 'p_result_ids p_status p_reason',
  correct_published_result: 'p_result_id p_weighted_score p_reason',
  create_enrollment: 'p_school_id p_student_id p_class_section_id p_enrolment_date',
  transfer_student: 'p_school_id p_student_id p_new_class_section_id p_transfer_type p_notes',
  promote_class_students: 'p_school_id p_student_ids p_destination_section_id p_notes',
  register_student: 'p_school_id p_student p_guardians',
};

export const jsonArguments = new Set(['p_records', 'p_scores', 'p_student', 'p_guardians']);
