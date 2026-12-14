import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { isValidMark, type ClassRoster, type DemoSchool, type TermRecord } from './model';

const stages = {
  draft: 'Draft',
  submitted: 'Submitted for approval',
  approved: 'Approved and locked',
  correction: 'Correction draft',
} as const;

type MarksProps = {
  roster: ClassRoster;
  school: DemoSchool;
  term: string;
  record: TermRecord;
  onChange: (record: TermRecord, message?: string) => void;
};

function MarkRows({ roster, school, record, onEdit, showErrors }: Pick<MarksProps, 'roster' | 'school' | 'record'> & {
  onEdit?: (id: string, subject: number, value: string) => void;
  showErrors?: boolean;
}) {
  return (
    <ul className="divide-y divide-slate-200 border-y border-slate-200">
      {roster.pupils.map((pupil) => (
        <li key={pupil.id} className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-start">
          <div className="min-w-0 break-words">
            <p className="font-semibold">{pupil.name}</p>
            <p className="text-xs text-slate-600">{pupil.id}</p>
          </div>
          {school.subjects.map((subject, index) => {
            const value = record.marks[pupil.id]?.[index] ?? '';
            return onEdit ? (
              <Input
                key={subject} label={subject} aria-label={`${subject} mark for ${pupil.name} (${pupil.id})`}
                inputMode="decimal" maxLength={6} value={value} required
                error={showErrors && !isValidMark(value) ? 'Enter 0 to 100, with up to two decimal places.' : undefined}
                onChange={(event) => onEdit(pupil.id, index, event.target.value)}
              />
            ) : (
              <div key={subject} className="text-sm">
                <span className="text-slate-600">{subject}: </span>
                <strong className="tabular-nums">{value || '—'}</strong>
              </div>
            );
          })}
        </li>
      ))}
    </ul>
  );
}

export function TeacherMarks({ roster, school, term, record, onChange }: MarksProps) {
  const [showErrors, setShowErrors] = useState(false);
  const [review, setReview] = useState(false);
  const editable = record.stage === 'draft' || record.stage === 'correction';
  const total = roster.pupils.length * school.subjects.length;
  const valid = roster.pupils.reduce((count, pupil) =>
    count + school.subjects.filter((_, index) => isValidMark(record.marks[pupil.id]?.[index])).length, 0);

  function editMark(id: string, index: number, value: string) {
    if (!editable) return;
    const values = school.subjects.map((_, i) => i === index ? value : record.marks[id]?.[i] ?? '');
    onChange({ ...record, marks: { ...record.marks, [id]: values } });
  }

  function reviewMarks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable) return;
    if (valid !== total) {
      setShowErrors(true);
      const form = event.currentTarget;
      requestAnimationFrame(() => form.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus());
      return;
    }
    setReview(true);
  }

  return (
    <Card>
      <CardHeader title="0.5 · Marks entry" description={`${roster.name} · ${term} · Marks out of 100`} action={<Badge variant="navy">{stages[record.stage]}</Badge>} />
      <form onSubmit={reviewMarks} noValidate className="space-y-4">
        <p className="text-sm text-slate-600">{valid} of {total} marks entered and valid. Grades are provisional demo values.</p>
        {record.stage === 'correction' && <p className="break-words text-sm"><strong>Correction reason:</strong> {record.reason}</p>}
        {showErrors && valid < total && <p role="alert" className="text-sm text-error-700">Complete or correct all marks before submitting.</p>}
        <MarkRows roster={roster} school={school} record={record} showErrors={showErrors} onEdit={editable ? editMark : undefined} />
        {editable && <Button type="submit">Review marks</Button>}
      </form>
      <Modal open={review} onClose={() => setReview(false)} title="Review marks before submission" description={`${roster.name} · ${term}`}
        footer={<><Button variant="outline" onClick={() => setReview(false)}>Keep editing</Button><Button onClick={() => {
          if (!editable || valid !== total) return;
          setReview(false);
          onChange({ ...record, stage: 'submitted' }, 'Marks submitted. Switch to Academic approver to review.');
        }}>Confirm submission</Button></>}>
        <MarkRows roster={roster} school={school} record={record} />
      </Modal>
    </Card>
  );
}

export function Approval({ roster, school, term, record, onChange }: MarksProps) {
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const nextVersion = record.versions.length + 1;

  function openCorrection(event: FormEvent) {
    event.preventDefault();
    if (record.stage !== 'approved') return;
    if (!reason.trim()) {
      setReasonError(true);
      return;
    }
    setReason('');
    setReasonError(false);
    onChange({ ...record, stage: 'correction', reason: reason.trim() }, 'Correction opened. Switch to Teacher to amend and resubmit.');
  }

  return (
    <Card>
      <CardHeader title="0.6 · Approval" description={`${roster.name} · ${term}`} action={<Badge variant={record.stage === 'approved' ? 'success' : 'navy'}>{stages[record.stage]}</Badge>} />
      {record.stage === 'submitted' || record.stage === 'approved' ? (
        <div className="space-y-4">
          {!!record.reason && <p className="break-words text-sm"><strong>Correction reason:</strong> {record.reason}</p>}
          <MarkRows roster={roster} school={school} record={record} />
          {record.stage === 'submitted' ? (
            <Button onClick={() => setConfirm(true)}>Approve marks</Button>
          ) : (
            <form onSubmit={openCorrection} noValidate className="space-y-3">
              <p className="text-sm text-slate-600">Approved marks are locked. Open a correction to send an editable copy back to the teacher. The current report stays available until the correction is approved.</p>
              <Textarea name="correctionReason" label="Correction reason" value={reason} maxLength={300} required
                error={reasonError ? 'Enter a reason for the correction.' : undefined}
                onChange={(event) => { setReason(event.target.value); setReasonError(false); }} />
              <Button type="submit" variant="outline">Open correction</Button>
            </form>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-600">Waiting for the teacher to {record.stage === 'correction' ? 'resubmit the correction' : 'submit marks'}.</p>
      )}
      {record.versions.length > 0 && (
        <div className="mt-5 border-t border-slate-200 pt-3">
          <h3 className="font-sans text-sm font-semibold">Approved versions</h3>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {record.versions.map((version) => <li className="break-words" key={version.number}>Version {version.number}{version.reason ? ` · ${version.reason}` : ' · Initial approval'}</li>)}
          </ul>
        </div>
      )}
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirm approval"
        footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={() => {
          if (record.stage !== 'submitted') return;
          setConfirm(false);
          onChange({ ...record, stage: 'approved', reason: undefined, versions: [
            ...record.versions,
            { number: nextVersion, marks: record.marks, reason: record.reason },
          ] }, `Version ${nextVersion} approved. Report cards are ready to preview.`);
        }}>Confirm approval</Button></>}>
        <p className="text-sm">Lock these marks and make version {nextVersion} available as a demo report card.</p>
      </Modal>
    </Card>
  );
}
