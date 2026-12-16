import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { test } from 'node:test';
import pg from 'pg';
import { createApp } from '../dist/app.js';
import { readServerConfig } from '../dist/config.js';
import { withUserContext } from '../dist/db/index.js';

test('configuration requires a PostgreSQL URL and validates the listen port', () => {
  assert.throws(() => readServerConfig({}), /DATABASE_URL/);
  const badUrl = 'https://user:fixture-password@example.invalid/db';
  assert.throws(() => readServerConfig({ DATABASE_URL: badUrl }), (error) => {
    assert.match(error.message, /DATABASE_URL/);
    assert.doesNotMatch(error.message, /fixture-password/);
    return true;
  });
  assert.throws(() => readServerConfig({ PORT: '65536' }), /PORT/);
  assert.equal(readServerConfig({ DATABASE_URL: 'postgres://localhost/campusos' }).port, 3001);
});

test('API stays live and readiness returns a bounded 503 during a database outage', async (t) => {
  // Accept TCP but never complete the Postgres handshake to exercise the timeout.
  const sockets = new Set();
  const endpoint = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  await new Promise((resolve) => endpoint.listen(0, '127.0.0.1', resolve));
  const { port } = endpoint.address();
  const app = createApp(`postgres://api:fixture-password@127.0.0.1:${port}/campusos`, false);
  t.after(async () => {
    await app.close();
    for (const socket of sockets) socket.destroy();
    await new Promise((resolve) => endpoint.close(resolve));
  });
  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  const ready = await fetch(address + '/api/health', { signal: AbortSignal.timeout(5000) });
  assert.equal(ready.status, 503);
  assert.deepEqual(await ready.json(), { status: 'unavailable', database: 'unavailable' });
  const live = await fetch(address + '/api/health/live');
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { status: 'ok' });
});

const testUrl = process.env.TEST_DATABASE_URL;

test('PostgreSQL is ready and has exactly the expected migration history and tables', { skip: !testUrl }, async (t) => {
  const app = createApp(testUrl, false);
  const pool = new pg.Pool({ connectionString: testUrl, connectionTimeoutMillis: 3000, max: 1 });
  t.after(async () => { await Promise.all([app.close(), pool.end()]); });
  const response = await app.inject('/api/health');
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().database, 'connected');

  const folder = new URL('../migrations/', import.meta.url);
  const { entries } = JSON.parse(await readFile(new URL('meta/_journal.json', folder), 'utf8'));
  const expected = await Promise.all(entries.map(async ({ tag, when }) => {
    const sql = await readFile(new URL(tag + '.sql', folder), 'utf8');
    return { hash: createHash('sha256').update(sql).digest('hex'), created_at: String(when) };
  }));
  const { rows } = await pool.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at');
  assert.deepEqual(rows, expected);

  const userId = '11111111-1111-4111-8111-111111111111';
  const actor = await withUserContext(pool, userId, (client) =>
    client.query('SELECT public.current_user_id() AS id'));
  assert.equal(actor.rows[0].id, userId);
  const reused = await pool.query('SELECT public.current_user_id() AS id');
  assert.equal(reused.rows[0].id, null);

  const names = ['schools', 'school_memberships', 'classes', 'students', 'assessments', 'assessment_scores', 'term_results', 'result_history'];
  const tables = await pool.query(
    "SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = ANY($1)",
    [names],
  );
  assert.equal(tables.rowCount, names.length);
  for (const table of tables.rows) assert.equal(table.relrowsecurity, true, table.relname);
});

test('Node auth registers a school, restores and revokes sessions, and respects school access', { skip: !testUrl }, async (t) => {
  const app = createApp(testUrl, false);
  t.after(() => app.close());
  const email = 'new-owner-' + randomUUID() + '@example.invalid';
  const password = 'local-test-password';
  const registration = { email, password, firstName: 'Ada', lastName: 'Test', schoolName: 'Test School', schoolType: 'both' };
  const post = (path, payload = {}, cookie) => app.inject({
    method: 'POST', url: '/api/auth/' + path, payload, headers: cookie ? { cookie } : {},
  });

  const badLogin = await post('login', { email, password });
  assert.equal(badLogin.statusCode, 401);

  const created = await post('register', registration);
  assert.equal(created.statusCode, 201, created.payload);
  const cookie = created.headers['set-cookie'].split(';')[0];
  assert.match(created.headers['set-cookie'], /HttpOnly; SameSite=Strict/);
  const account = created.json();
  const schoolId = account.memberships[0].school_id;
  assert.equal(account.profile.first_name, 'Ada');
  assert.equal(account.memberships[0].role, 'school_owner');
  assert.equal(account.memberships[0].schools.name, 'Test School');

  const duplicate = await post('register', { ...registration, email: email.toUpperCase() });
  assert.equal(duplicate.statusCode, 409);

  const session = await app.inject({ url: '/api/auth/session', headers: { cookie } });
  assert.equal(session.json().account.user.id, account.user.id);
  const dashboard = await app.inject({ url: '/api/schools/' + schoolId + '/dashboard', headers: { cookie } });
  assert.equal(dashboard.statusCode, 200, dashboard.payload);
  const inaccessible = await app.inject({ url: '/api/schools/' + randomUUID() + '/dashboard', headers: { cookie } });
  assert.equal(inaccessible.statusCode, 403);

  const logout = await post('logout', {}, cookie);
  assert.equal(logout.statusCode, 204);
  const ended = await app.inject({ url: '/api/auth/session', headers: { cookie } });
  assert.equal(ended.json().account, null);
  const login = await post('login', { email: email.toUpperCase(), password });
  assert.equal(login.statusCode, 200, login.payload);
  assert.equal(login.json().user.id, account.user.id);
});

test('academic workflows and school notices run through Node with school-scoped permissions', { skip: !testUrl }, async (t) => {
  const app = createApp(testUrl, false);
  const pool = new pg.Pool({ connectionString: testUrl });
  t.after(() => Promise.all([app.close(), pool.end()]));

  const request = (url, payload, cookie) => app.inject({
    url, method: payload === undefined ? 'GET' : 'POST', payload, headers: cookie ? { cookie } : {},
  });
  async function register(name) {
    const reply = await request('/api/auth/register', {
      email: randomUUID() + '@example.invalid', password: 'local-test-password',
      firstName: name, lastName: 'Sample', schoolName: name + ' School', schoolType: 'both',
    });
    assert.equal(reply.statusCode, 201, reply.payload);
    return {
      cookie: reply.headers['set-cookie'].split(';')[0],
      userId: reply.json().user.id,
      schoolId: reply.json().memberships[0].school_id,
    };
  }
  const owner = await register('Academics');
  const teacher = await register('Teacher');
  const parent = await register('Parent');
  const { schoolId, cookie } = owner;
  const post = (route, payload, who = cookie) => request('/api/academics/' + route, payload, who);
  const ok = (reply, status = 200) => {
    assert.equal(reply.statusCode, status, reply.payload);
    return reply.json();
  };
  const change = async (resource, record, operation = 'insert') =>
    ok(await post('change/' + resource, { schoolId, operation, record }));
  const read = async (resource, columns = ['id'], options = {}) =>
    ok(await post('read/' + resource, { schoolId, columns, filters: [], order: [], ...options })).data;
  const action = async (name, args, who = cookie) => ok(await post('action/' + name, args, who)).data;

  await change('academic_sessions', { name: '2020/2021', starts_on: '2020-09-01', ends_on: '2021-07-31' });
  const [session] = await read('academic_sessions');
  const [grade] = await read('grade_levels');
  await change('classes', { name: 'Primary 4', grade_level_id: grade.id, academic_session_id: session.id });
  const [classroomClass] = await read('classes');
  await change('class_sections', { name: 'A', class_id: classroomClass.id, academic_session_id: session.id });
  const [section] = await read('class_sections');
  await change('subjects', { name: 'Mathematics', code: 'MATH' });
  const [subject] = await read('subjects');
  await change('class_subjects', { class_id: classroomClass.id, subject_id: subject.id });
  await change('academic_terms', { name: 'First term', academic_session_id: session.id, starts_on: '2020-09-01', ends_on: '2020-12-18' });
  const [term] = await read('academic_terms');

  const studentId = await action('register_student', {
    p_school_id: schoolId, p_student: { first_name: 'Ari', last_name: 'Sample', date_of_birth: '2011-01-01', gender: 'other' },
    p_guardians: [{ full_name: 'Ari Guardian', phone: '00000000001', is_primary: true }],
  });
  const enrollmentId = await action('create_enrollment', {
    p_school_id: schoolId, p_student_id: studentId, p_class_section_id: section.id, p_enrolment_date: '2020-09-07',
  });
  const [row] = await read('enrollments', ['id', 'student_id'], { students: true });
  assert.equal(row.id, enrollmentId);
  assert.equal(row.students.first_name, 'Ari');

  await pool.query("INSERT INTO public.school_memberships (school_id, user_id, role) VALUES ($1, $2, 'teacher')", [schoolId, teacher.userId]);
  ok(await post('staff', {
    schoolId, record: { user_id: teacher.userId, employee_id: 'T001', full_name: 'Teacher Sample', status: 'active' }, assignTeacher: true,
  }));
  const [staff] = await read('staff_profiles');
  await change('teacher_assignments', { staff_profile_id: staff.id, class_section_id: section.id, subject_id: subject.id });

  const attendance = { p_school_id: schoolId, p_class_section_id: section.id, p_term_id: term.id, p_date: '2020-09-07' };
  const deniedAttendance = await post('action/save_attendance', { ...attendance, p_records: [{ student_id: studentId, status: 'present' }] }, teacher.cookie);
  assert.equal(deniedAttendance.statusCode, 422);
  for (const status of ['late', 'present']) {
    assert.equal(await action('save_attendance', { ...attendance, p_records: [{ student_id: studentId, status }] }), 1);
  }
  const recorded = await read('attendance_records', ['status', 'attendance_date']);
  assert.deepEqual(recorded, [{ attendance_date: '2020-09-07', status: 'present' }]);

  await change('assessment_types', { name: 'Exam' });
  const [type] = await read('assessment_types');
  await change('assessments', {
    name: 'End of term', academic_session_id: session.id, class_section_id: section.id, term_id: term.id,
    subject_id: subject.id, assessment_type_id: type.id, max_score: 100, weighting: 100,
  });
  const [assessment] = await read('assessments');
  await change('class_sections', { name: 'B', class_id: classroomClass.id, academic_session_id: session.id });
  const outsideSection = (await read('class_sections', ['id', 'name'])).find((item) => item.name === 'B');
  await change('assessments', {
    name: 'Section B exam', academic_session_id: session.id, class_section_id: outsideSection.id, term_id: term.id,
    subject_id: subject.id, assessment_type_id: type.id, max_score: 100, weighting: 100,
  });
  const otherAssessment = (await read('assessments', ['id', 'name'])).find((item) => item.name === 'Section B exam');
  const rejectedScore = await post('action/save_assessment_scores', {
    p_assessment_id: otherAssessment.id, p_scores: [{ student_id: studentId, score: 82 }], p_submit: true,
  }, teacher.cookie);
  assert.equal(rejectedScore.statusCode, 422);
  assert.equal(await action('save_assessment_scores', {
    p_assessment_id: assessment.id, p_scores: [{ student_id: studentId, score: 82 }], p_submit: true,
  }, teacher.cookie), 1);
  for (const p_approve of [false, true]) await action('review_assessment_scores', { p_assessment_id: assessment.id, p_approve });
  await change('grading_schemes', { name: 'Default grade scale', pass_mark: 50 });
  const [scheme] = await read('grading_schemes');
  await change('grading_bands', { grading_scheme_id: scheme.id, grade: 'A', minimum_score: 70, maximum_score: 100 });
  assert.equal(await action('compute_term_results', {
    p_school_id: schoolId, p_term_id: term.id, p_class_section_id: section.id, p_grading_scheme_id: scheme.id,
  }), 1);
  const [result] = await read('term_results', ['id', 'grade', 'weighted_score']);
  assert.equal(result.grade, 'A');
  assert.equal(result.weighted_score, 82);
  const [component] = await read('report_card_components', ['result_id', 'score', 'weighted_points']);
  assert.equal(component.result_id, result.id);
  assert.equal(component.score, 82);
  await pool.query("INSERT INTO public.school_memberships (school_id, user_id, role) VALUES ($1, $2, 'parent')", [schoolId, parent.userId]);
  await pool.query(
    "UPDATE public.guardians SET user_id = $2, email = (SELECT email FROM public.user_profiles WHERE id = $2) WHERE school_id = $1 AND full_name = 'Ari Guardian'",
    [schoolId, parent.userId],
  );
  const familyResults = async () => ok(await post('read/term_results', {
    schoolId, columns: ['student_id', 'status'], filters: [], order: [],
  }, parent.cookie)).data;
  assert.deepEqual(await familyResults(), []);
  for (const p_status of ['submitted', 'reviewed', 'approved', 'published']) {
    await action('transition_term_results', { p_result_ids: [result.id], p_status });
  }
  assert.equal((await read('term_results', ['status']))[0].status, 'published');
  assert.deepEqual(await familyResults(), [{ student_id: studentId, status: 'published' }]);
  const classroom = '/api/schools/' + schoolId + '/classrooms/' + section.id;
  const otherClassroom = '/api/schools/' + schoolId + '/classrooms/' + outsideSection.id;
  const layout = { revision: 0, rows: 3, columns: 4, seats: [{ row: 0, column: 1, enrollmentId }] };
  assert.equal((await request(classroom)).statusCode, 401);
  assert.equal((await request(classroom, undefined, parent.cookie)).statusCode, 403);
  assert.equal((await request(otherClassroom, undefined, teacher.cookie)).statusCode, 403);
  assert.equal((await request(otherClassroom + '/layout', layout, teacher.cookie)).statusCode, 403);
  assert.equal((await request('/api/schools/' + teacher.schoolId + '/classrooms/' + section.id, undefined, teacher.cookie)).statusCode, 403);
  assert.equal((await request(classroom, undefined, teacher.cookie)).statusCode, 200);
  const beforeSeating = ok(await request(classroom, undefined, teacher.cookie));
  assert.deepEqual(beforeSeating.roster, [{ id: enrollmentId, name: 'Ari Sample', attendance: 'present', attendanceDate: '2020-09-07' }]);
  assert.equal(beforeSeating.layout.revision, 0);
  const grades = ok(await request(classroom + '/pupils/' + enrollmentId, undefined, teacher.cookie));
  assert.deepEqual(grades.attendance, [{ date: '2020-09-07', status: 'present' }]);
  assert.deepEqual(grades.results, [{ subject: 'Mathematics', term: 'First term', grade: 'A', score: 82, status: 'published' }]);
  assert.equal((await request(classroom + '/layout', { ...layout, seats: [...layout.seats, { row: 1, column: 1, enrollmentId }] }, teacher.cookie)).statusCode, 422);
  assert.equal((await request(classroom + '/layout', { ...layout, seats: [{ row: 0, column: 1, enrollmentId: randomUUID() }] }, teacher.cookie)).statusCode, 422);
  assert.equal(ok(await request(classroom + '/layout', layout, teacher.cookie)).revision, 1);
  assert.equal((await request(classroom + '/layout', layout, cookie)).statusCode, 409);
  const saved = ok(await request(classroom, undefined, cookie)).layout;
  assert.deepEqual(saved.seats, layout.seats);
  const moved = { ...saved, seats: [{ row: 1, column: 1, enrollmentId }] };
  assert.equal(ok(await request(classroom + '/layout', moved, teacher.cookie)).revision, 2);
  assert.deepEqual(ok(await request(classroom, undefined, cookie)).layout.seats, moved.seats);
  await pool.query("UPDATE public.enrollments SET status = 'withdrawn' WHERE id = $1", [enrollmentId]);
  const withdrawn = ok(await request(classroom, undefined, teacher.cookie));
  assert.deepEqual(withdrawn.roster, []);
  assert.deepEqual(withdrawn.layout.seats, []);
  assert.deepEqual(ok(await request(classroom + '/pupils/' + enrollmentId, undefined, teacher.cookie)), { results: [], attendance: [] });
  assert.equal((await request(classroom + '/layout', { ...moved, revision: 2 }, teacher.cookie)).statusCode, 422);
  await pool.query("UPDATE public.enrollments SET status = 'active' WHERE id = $1", [enrollmentId]);


  const comment = { student_id: studentId, term_id: term.id, comment_type: 'head_teacher', comment: 'Good term.' };
  await change('report_card_comments', comment, 'upsert');
  await change('report_card_comments', { ...comment, comment: 'Excellent work.' }, 'upsert');
  assert.deepEqual(await read('report_card_comments', ['comment']), [{ comment: 'Excellent work.' }]);

  const lesson = {
    academic_session_id: session.id, term_id: term.id, class_section_id: section.id, subject_id: subject.id,
    teacher_profile_id: staff.id, day_of_week: 1, starts_at: '09:00', ends_at: '10:00',
  };
  await change('timetable_entries', lesson);
  const overlap = await post('change/timetable_entries', { schoolId, operation: 'insert', record: lesson });
  assert.equal(overlap.statusCode, 422);
  assert.match(overlap.json().message, /Schedule conflict/);

  const foreign = await post('read/classes', { schoolId: teacher.schoolId, columns: ['id'], filters: [], order: [] });
  assert.equal(foreign.statusCode, 403);
  assert.equal((await post('action/complete_school_onboarding', { p_school_id: schoolId })).statusCode, 404);

  const platform = '/api/platform/schools';
  assert.equal((await request(platform)).statusCode, 401);
  assert.equal((await request(platform, undefined, cookie)).statusCode, 403);
  await pool.query('INSERT INTO public.platform_operators (user_id) VALUES ($1)', [owner.userId]);
  const console = ok(await request(platform, undefined, cookie));
  assert.ok(console.schools.some((school) => school.id === schoolId));
  assert.ok(console.schools.some((school) => school.id === teacher.schoolId));
  assert.equal(console.schools.find((school) => school.id === schoolId).name, 'Academics School');
  assert.equal(ok(await request(platform + '?search=Teacher%20School', undefined, cookie)).schools[0].id, teacher.schoolId);
  assert.equal(ok(await request('/api/auth/session', undefined, cookie)).account.platformAccess, true);
  const draftPath = '/api/schools/' + schoolId + '/announcement-drafts';
  const facts = { topic: 'School briefing', details: 'Meet at 9 a.m. in the hall.', audience: 'families' };
  const providerKey = process.env.OPENAI_API_KEY;
  try {
    delete process.env.OPENAI_API_KEY;
    const draft = ok(await request(draftPath, facts, cookie));
    assert.equal(draft.source, 'template');
    assert.match(draft.body, /Meet at 9 a.m. in the hall./);
    assert.equal((await request(draftPath, facts, teacher.cookie)).statusCode, 403);
  } finally {
    if (providerKey !== undefined) process.env.OPENAI_API_KEY = providerKey;
  }

  await t.test('configured drafting sends only supplied facts and leaves publishing to the user', async (child) => {
    const oldKey = process.env.OPENAI_API_KEY;
    const oldModel = process.env.OPENAI_ANNOUNCEMENT_MODEL;
    process.env.OPENAI_API_KEY = 'fixture-key';
    process.env.OPENAI_ANNOUNCEMENT_MODEL = 'fixture-model';
    const attempts = [];
    const provider = child.mock.method(globalThis, 'fetch', async (url, options) => {
      attempts.push({ url, body: JSON.parse(options.body) });
      if (attempts.length === 1) return Response.json({ status: 'completed', output: [{
        type: 'message', content: [{ type: 'output_text', text: 'Dear families, meet at 9 a.m. in the hall.' }],
      }] });
      return new Response(null, { status: 503 });
    });
    try {
      assert.equal((await request(draftPath, facts, parent.cookie)).statusCode, 403);
      assert.equal(attempts.length, 0);
      const draft = ok(await request(draftPath, facts, cookie));
      assert.equal(draft.source, 'ai');
      assert.equal(attempts[0].url, 'https://api.openai.com/v1/responses');
      assert.equal(attempts[0].body.model, 'fixture-model');
      assert.equal(attempts[0].body.store, false);
      assert.deepEqual(JSON.parse(attempts[0].body.input), facts);
      const { rows } = await pool.query('SELECT id FROM public.school_announcements WHERE school_id = $1', [schoolId]);
      assert.deepEqual(rows, []);
      assert.equal((await request(draftPath, facts, cookie)).statusCode, 503);
    } finally {
      provider.mock.restore();
      if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = oldKey;
      if (oldModel === undefined) delete process.env.OPENAI_ANNOUNCEMENT_MODEL;
      else process.env.OPENAI_ANNOUNCEMENT_MODEL = oldModel;
    }
  });

  const fees = '/api/schools/' + schoolId + '/fees';
  const setup = { name: 'Term tuition', amount: '31500.50' };
  const fee = ok(await request(fees, setup, cookie), 201);
  assert.equal(fee.amount, setup.amount);
  assert.equal((await request(fees, { ...setup, name: 'TERM TUITION' }, cookie)).statusCode, 409);
  assert.equal((await request(fees, { name: 'Invalid', amount: '4.123' }, cookie)).statusCode, 400);
  assert.equal((await request(fees, undefined, teacher.cookie)).statusCode, 403);
  assert.equal((await request(fees, undefined, parent.cookie)).statusCode, 403);
  await pool.query("INSERT INTO public.school_memberships (school_id, user_id, role) VALUES ($1, $2, 'bursar')", [schoolId, teacher.userId]);
  assert.deepEqual(ok(await request(fees, undefined, teacher.cookie)).fees, [fee]);
  assert.equal((await request('/api/schools/' + teacher.schoolId + '/fees', undefined, cookie)).statusCode, 403);

  const notices = '/api/schools/' + schoolId + '/announcements';
  const newNotice = { title: 'Term dates', body: 'School reopens on Monday.' };
  ok(await request(notices, newNotice, cookie), 201);
  assert.equal((await request(notices, newNotice, teacher.cookie)).statusCode, 403);
  const feed = ok(await request(notices, undefined, teacher.cookie));
  assert.equal(feed.items[0].title, newNotice.title);
  assert.equal(feed.canPublish, false);
  assert.ok(Number.isFinite(Date.parse(feed.items[0].publishedAt)));
  assert.equal((await request('/api/schools/' + teacher.schoolId + '/announcements', undefined, cookie)).statusCode, 403);

  await t.test('foreign school reads, writes and direct database access stay isolated', async () => {
    const foreignSchool = teacher.schoolId;
    const endpoints = [
      ['/api/schools/' + foreignSchool + '/dashboard', undefined, 403],
      ['/api/schools/' + foreignSchool + '/announcements', newNotice, 403],
      ['/api/schools/' + foreignSchool + '/announcement-drafts', facts, 403],
      ['/api/schools/' + foreignSchool + '/fees', setup, 403],
      ['/api/academics/change/classes', { schoolId: foreignSchool, operation: 'insert', record: { name: 'Foreign class' } }, 403],
    ];
    for (const [path, payload, status] of endpoints) {
      assert.equal((await request(path, payload, cookie)).statusCode, status, path);
    }
    await withUserContext(pool, parent.userId, async (client) => {
      const fees = await client.query('SELECT id FROM public.fee_catalogue WHERE school_id = $1', [schoolId]);
      assert.equal(fees.rowCount, 0);
      const directory = await client.query("SELECT id FROM public.platform_school_directory('', 0, 25)");
      assert.equal(directory.rowCount, 0);
      const access = await client.query("SELECT has_table_privilege(current_user, 'public.platform_operators', 'INSERT') AS allowed");
      assert.equal(access.rows[0].allowed, false);
    });
  });

  await t.test('revoked access is enforced on sessions that are already signed in', async () => {
    await pool.query('DELETE FROM public.platform_operators WHERE user_id = $1', [owner.userId]);
    assert.equal((await request(platform, undefined, cookie)).statusCode, 403);
    assert.equal(ok(await request('/api/auth/session', undefined, cookie)).account.platformAccess, false);
    await pool.query(
      'UPDATE public.school_memberships SET is_active = false WHERE school_id = $1 AND user_id = $2',
      [schoolId, teacher.userId],
    );
    for (const path of [classroom, fees, notices]) {
      assert.equal((await request(path, undefined, teacher.cookie)).statusCode, 403, path);
    }
    assert.equal(ok(await request('/api/auth/session', undefined, teacher.cookie)).account.memberships.some(
      (membership) => membership.school_id === schoolId,
    ), false);
  });
});
