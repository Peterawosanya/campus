import { useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { gradeFor, type ApprovedVersion, type ClassRoster, type DemoSchool } from './model';

export function ReportPreview({ school, roster, term, versions }: {
  school: DemoSchool;
  roster: ClassRoster;
  term: string;
  versions: ApprovedVersion[];
}) {
  const [pupilId, setPupilId] = useState(roster.pupils[0].id);
  const [versionNumber, setVersionNumber] = useState(versions[versions.length - 1].number);
  const pupil = roster.pupils.find((entry) => entry.id === pupilId) ?? roster.pupils[0];
  const version = versions.find((entry) => entry.number === versionNumber) ?? versions[versions.length - 1];

  return (
    <Card className="demo-report">
      <div className="demo-screen-only mb-6 grid items-end gap-3 border-b pb-4 sm:grid-cols-[1fr_1fr_auto]">
        <Select label="Report pupil" value={pupilId} onChange={(event) => setPupilId(event.target.value)}>
          {roster.pupils.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({entry.id})</option>)}
        </Select>
        <Select label="Approved version" value={versionNumber} onChange={(event) => setVersionNumber(Number(event.target.value))}>
          {[...versions].reverse().map((entry) => <option key={entry.number} value={entry.number}>Version {entry.number}</option>)}
        </Select>
        <Button onClick={() => window.print()}><Printer className="size-4" aria-hidden="true" /> Print report card</Button>
      </div>
      <article aria-labelledby="demo-report-heading">
        <header className="border-t-4 border-navy-900 pt-5">
          <p className="text-sm font-semibold text-primary-700">{school.name}</p>
          <h2 id="demo-report-heading" className="my-2 text-3xl">Pupil report card</h2>
          <p className="text-sm font-semibold text-slate-700">Fictional demonstration · Provisional grades · Version {version.number}</p>
        </header>
        <dl className="my-5 grid gap-3 border-y border-slate-200 py-4 text-sm sm:grid-cols-2">
          <div className="min-w-0 break-words"><dt className="text-slate-600">Pupil</dt><dd className="font-semibold">{pupil.name} ({pupil.id})</dd></div>
          <div className="min-w-0 break-words"><dt className="text-slate-600">Class</dt><dd className="font-semibold">{roster.name}</dd></div>
          <div><dt className="text-slate-600">Term</dt><dd className="font-semibold">{term}</dd></div>
          <div><dt className="text-slate-600">Academic year</dt><dd className="font-semibold">{school.year}</dd></div>
        </dl>
        <table className="workspace-table table-fixed break-words" aria-label="Subject marks and provisional grades">
          <thead><tr><th scope="col" className="w-2/5">Subject</th><th scope="col">Mark / 100</th><th scope="col">Grade</th></tr></thead>
          <tbody>
            {school.subjects.map((subject, index) => {
              const mark = version.marks[pupil.id][index];
              return <tr key={subject}><th scope="row" className="!bg-white">{subject}</th><td>{mark}</td><td>{gradeFor(Number(mark), school)}</td></tr>;
            })}
          </tbody>
        </table>
        {version.reason && <p className="mt-5 break-words text-sm"><strong>Correction reason:</strong> {version.reason}</p>}
      </article>
    </Card>
  );
}
