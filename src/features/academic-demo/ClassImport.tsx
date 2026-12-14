import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { TableScroll } from '@/components/ui/TableScroll';
import { previewCsv, sampleCsv, type ClassRoster, type CsvPreview, type Pupil } from './model';

function Roster({ pupils }: { pupils: Pupil[] }) {
  return (
    <TableScroll label="Class roster">
      <table className="workspace-table">
        <thead><tr><th scope="col">Pupil ID</th><th scope="col">Pupil name</th></tr></thead>
        <tbody>{pupils.map((pupil) => <tr key={pupil.id}><td>{pupil.id}</td><td>{pupil.name}</td></tr>)}</tbody>
      </table>
    </TableScroll>
  );
}

export function ClassImport({ roster, suggestedName, onImport }: {
  roster?: ClassRoster;
  suggestedName: string;
  onImport: (roster: ClassRoster) => void;
}) {
  const [name, setName] = useState(suggestedName);
  const [preview, setPreview] = useState<CsvPreview>();
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState<string>();
  const request = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  async function readFile(file?: File) {
    const number = ++request.current;
    setPreview(undefined);
    setBusy(Boolean(file));
    if (!file) return;
    try {
      const result = file.size > 128 * 1024
        ? { pupils: [], errors: ['Choose a CSV smaller than 128 KB.'] }
        : previewCsv(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
      if (number === request.current) setPreview(result);
    } catch {
      if (number === request.current) setPreview({ pupils: [], errors: ['The file could not be read. Save it as UTF-8 CSV and try again.'] });
    } finally {
      if (number === request.current) setBusy(false);
    }
  }

  function loadSample() {
    request.current += 1;
    if (fileInput.current) fileInput.current.value = '';
    setBusy(false);
    setPreview(previewCsv(sampleCsv));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (roster || !preview?.pupils.length || preview.errors.length || busy) return;
    if (!name.trim()) {
      setNameError('Enter a class name.');
      return;
    }
    onImport({ name: name.trim(), pupils: preview.pupils });
  }

  return (
    <Card>
      <CardHeader title="0.4 · Class import" description="Preview a fictional class roster before importing it into this session." />
      {roster ? (
        <div className="space-y-3">
          <p><strong>{roster.name}</strong> · {roster.pupils.length} pupils imported</p>
          <Roster pupils={roster.pupils} />
          <p className="text-sm text-slate-600">Switch to Teacher to enter marks. Each sample school has one class for this session.</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Input label="Class name" value={name} maxLength={60} error={nameError} onChange={(event) => { setName(event.target.value); setNameError(undefined); }} />
          <Input ref={fileInput} label="Fictional pupil CSV" type="file" accept=".csv,text/csv" hint="Required columns: student_id and student_name. Use fictional pupils only." onChange={(event) => void readFile(event.target.files?.[0])} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={loadSample}>Load sample CSV</Button>
            <a className="text-sm font-semibold text-primary-700 underline" download="campusos-sample.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleCsv)}`}>Download sample</a>
          </div>
          {busy && <p role="status">Reading CSV…</p>}
          {!!preview?.errors.length && (
            <div role="alert" className="border-l-4 border-error-600 bg-error-50 p-3 text-sm text-error-700">
              <p className="font-semibold">Fix the CSV and choose the updated file.</p>
              <ul className="mt-1 list-disc pl-5">{preview.errors.map((error) => <li key={error}>{error}</li>)}</ul>
            </div>
          )}
          {!!preview?.pupils.length && (
            <div className="space-y-2">
              <p role="status" className="text-sm text-slate-600">{preview.pupils.length} valid pupils in preview</p>
              <Roster pupils={preview.pupils} />
            </div>
          )}
          <Button type="submit" disabled={!preview?.pupils.length || !!preview.errors.length || busy}>Import class</Button>
        </form>
      )}
    </Card>
  );
}
