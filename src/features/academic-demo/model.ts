export const schools = {
  cedarfield: {
    name: 'Cedarfield Academy',
    classLabel: 'Primary 5',
    terms: ['First Term', 'Second Term', 'Third Term'],
    year: '2026/2027',
    subjects: ['Mathematics', 'English Language'],
    bands: [[70, 'A'], [60, 'B'], [50, 'C'], [40, 'D'], [0, 'F']],
  },
  harbour: {
    name: 'Harbour View School',
    classLabel: 'Year 6',
    terms: ['Autumn Term', 'Spring Term', 'Summer Term'],
    year: '2026/27',
    subjects: ['Mathematics', 'Science'],
    bands: [[85, 'Distinction'], [70, 'Merit'], [50, 'Pass'], [0, 'Developing']],
  },
} as const;

export type SchoolKey = keyof typeof schools;
export type DemoSchool = (typeof schools)[SchoolKey];
export type Pupil = { id: string; name: string };
export type ClassRoster = { name: string; pupils: Pupil[] };
export type Marks = Record<string, string[]>;
export type ApprovedVersion = { number: number; marks: Marks; reason?: string };
export type TermRecord = {
  stage: 'draft' | 'submitted' | 'approved' | 'correction';
  marks: Marks;
  versions: ApprovedVersion[];
  reason?: string;
};
export type SchoolRecord = { roster?: ClassRoster; terms: Record<string, TermRecord> };

export const emptyTerm: TermRecord = { stage: 'draft', marks: {}, versions: [] };
export const emptySchool: SchoolRecord = { terms: {} };
export const sampleCsv = 'student_id,student_name\r\nDEMO-001,Ari Sample\r\nDEMO-002,Robin Example\r\nDEMO-003,Sam Fiction\r\n';

export function isValidMark(value = '') {
  return /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) <= 100;
}

export function gradeFor(mark: number, school: DemoSchool) {
  return school.bands.find(([minimum]) => mark >= minimum)?.[1] ?? '—';
}

export type CsvPreview = { pupils: Pupil[]; errors: string[] };

export function previewCsv(input: string): CsvPreview {
  const rows: { number: number; fields: string[] }[] = [];
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let rowLine = 1;

  for (let i = 0; i <= text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === undefined) return { pupils: [], errors: [`Line ${rowLine}: unclosed quote.`] };
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        field += char;
        if (char === '\n') line += 1;
      }
    } else if (char === ',' || char === '\n' || char === undefined) {
      fields.push(field.trim());
      field = '';
      closed = false;
      if (char !== ',') {
        if (fields.length > 1 || fields[0]) rows.push({ number: rowLine, fields });
        fields = [];
        line += 1;
        rowLine = line;
      }
    } else if (char === '"' && !field && !closed) {
      quoted = true;
    } else if (closed || char === '"') {
      return { pupils: [], errors: [`Line ${line}: unexpected character next to a quote.`] };
    } else {
      field += char;
    }
  }

  const [header, ...records] = rows;
  if (!header) return { pupils: [], errors: ['The file is empty. Add a header and at least one pupil.'] };
  const headers = header.fields.map((name) => name.toLowerCase());
  const idColumn = headers.indexOf('student_id');
  const nameColumn = headers.indexOf('student_name');
  if (idColumn < 0 || nameColumn < 0 || headers.length !== 2) {
    return { pupils: [], errors: ['Use exactly two columns: student_id and student_name.'] };
  }
  if (!records.length) return { pupils: [], errors: ['Add at least one pupil below the header.'] };
  if (records.length > 100) return { pupils: [], errors: ['This demo supports up to 100 pupils per class.'] };

  const pupils: Pupil[] = [];
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const { number, fields: cells } of records) {
    const id = cells[idColumn];
    const name = cells[nameColumn];
    if (cells.length !== 2 || !id || !name || id.length > 40 || name.length > 100) {
      errors.push(`Line ${number}: provide both fields. IDs can have up to 40 characters and names up to 100.`);
    } else if (ids.has(id.toLowerCase())) {
      errors.push(`Line ${number}: student ID is duplicated.`);
    } else {
      ids.add(id.toLowerCase());
      pupils.push({ id, name });
    }
  }
  return { pupils, errors };
}
