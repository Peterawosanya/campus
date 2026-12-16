import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { PageHeading } from '@/components/ui/PageHeading';
import { ClassImport } from '@/features/academic-demo/ClassImport';
import { Approval, TeacherMarks } from '@/features/academic-demo/TermMarks';
import { ReportPreview } from '@/features/academic-demo/ReportPreview';
import { emptySchool, emptyTerm, schools, type SchoolKey, type SchoolRecord, type TermRecord } from '@/features/academic-demo/model';

const roles = ['School admin', 'Teacher', 'Academic approver'] as const;
type Role = (typeof roles)[number];

export function AcademicWorkflowDemoPage() {
  const [schoolKey, setSchoolKey] = useState<SchoolKey>('cedarfield');
  const [role, setRole] = useState<Role>('School admin');
  const [termIndex, setTermIndex] = useState(0);
  const [records, setRecords] = useState<Partial<Record<SchoolKey, SchoolRecord>>>({});
  const [viewReport, setViewReport] = useState(false);
  const [status, setStatus] = useState('');

  const school = schools[schoolKey];
  const schoolRecord = records[schoolKey] ?? emptySchool;
  const { roster } = schoolRecord;
  const term = school.terms[termIndex];
  const record = schoolRecord.terms[term] ?? emptyTerm;
  const context = schoolKey + ':' + term;

  function updateTerm(next: TermRecord, message?: string) {
    setRecords((current) => {
      const previous = current[schoolKey] ?? emptySchool;
      return { ...current, [schoolKey]: { ...previous, terms: { ...previous.terms, [term]: next } } };
    });
    if (message) setStatus(message);
  }

  function resetView() {
    setViewReport(false);
    setStatus('');
  }

  return (
    <div className="demo-shell mx-auto min-h-screen max-w-6xl space-y-section p-workspace">
      <div className="demo-screen-only space-y-section">
        <Link to="/" className="inline-flex text-sm font-semibold text-primary-700 underline">CampusOS sign-in</Link>
        <PageHeading title="Academic workflow demo" description="Import a class, submit marks, approve them, and print a report card using fictional data." />
        <p className="border-l-4 border-primary-500 bg-primary-50 p-3 text-sm text-primary-800">
          Fictional data only. This demo keeps data in this page session and clears it when you reload or leave. Role switches simulate school roles. Approved reports contain provisional grades.
        </p>
        <Card className="grid items-end gap-4 sm:grid-cols-3">
          <Select label="Sample school" value={schoolKey} onChange={(event) => {
            resetView();
            setSchoolKey(event.target.value as SchoolKey);
            setTermIndex(0);
            setRole('School admin');
          }}>
            {Object.entries(schools).map(([key, value]) => <option key={key} value={key}>{value.name}</option>)}
          </Select>
          <Select label="Acting role" value={role} onChange={(event) => { resetView(); setRole(event.target.value as Role); }}>
            {roles.map((value) => <option key={value}>{value}</option>)}
          </Select>
          <Select label="Term" value={termIndex} onChange={(event) => { resetView(); setTermIndex(Number(event.target.value)); }}>
            {school.terms.map((value, index) => <option key={value} value={index}>{value}</option>)}
          </Select>
        </Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600"><strong>Class:</strong> {roster?.name ?? 'Awaiting import'}</p>
          {record.versions.length > 0 && (
            <Button variant="outline" onClick={() => setViewReport((open) => !open)}>
              {viewReport ? 'Back to role workspace' : 'Preview report card'}
            </Button>
          )}
        </div>
        <div role="status" aria-atomic="true" className={status ? 'border-l-4 border-success-600 bg-success-50 p-3 text-sm text-success-700' : 'sr-only'}>{status}</div>
      </div>
      {viewReport && roster && record.versions.length > 0 ? (
        <ReportPreview key={context} school={school} roster={roster} term={term} versions={record.versions} />
      ) : role === 'School admin' ? (
        <ClassImport key={schoolKey} roster={roster} suggestedName={school.classLabel} onImport={(nextRoster) => {
          setRecords((current) => {
            const previous = current[schoolKey] ?? emptySchool;
            if (previous.roster) return current;
            return { ...current, [schoolKey]: { ...previous, roster: nextRoster } };
          });
          setStatus(`Class imported with ${nextRoster.pupils.length} fictional pupils.`);
        }} />
      ) : !roster ? (
        <Card><p>Switch to School admin and import a class to continue.</p></Card>
      ) : role === 'Teacher' ? (
        <TeacherMarks key={context} roster={roster} school={school} term={term} record={record} onChange={updateTerm} />
      ) : (
        <Approval key={context} roster={roster} school={school} term={term} record={record} onChange={updateTerm} />
      )}
    </div>
  );
}
